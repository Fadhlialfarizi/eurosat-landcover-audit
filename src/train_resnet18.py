"""Fine-tune ResNet18 (ImageNet pretrained) on EuroSAT RGB with strict val-only selection."""

from __future__ import annotations

import argparse
import csv
import json
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import f1_score
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms
from torchvision.transforms import InterpolationMode

from src.config import (
    CLASSES,
    IMAGENET_MEAN,
    IMAGENET_STD,
    IMG_SIZE,
    MODELS_DIR,
    NUM_CLASSES,
    OUTPUTS_DIR,
    RAW_DIR,
    RESNET18_BATCH_SIZE,
    RESNET18_EPOCHS,
    RESNET18_LR,
    RESNET18_WEIGHT_DECAY,
    SEED,
    SPLITS_CSV,
    ensure_dirs,
)


def seed_everything(seed: int = SEED) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


class RandomRotate90:
    """Deterministic-safe random 90-degree rotation for nadir satellite imagery."""

    def __call__(self, img: Image.Image) -> Image.Image:
        k = random.randint(0, 3)
        if k == 0:
            return img
        return img.rotate(90 * k)


def build_transforms(img_size: int = IMG_SIZE) -> tuple[transforms.Compose, transforms.Compose]:
    train_tf = transforms.Compose([
        transforms.Resize((img_size, img_size), interpolation=InterpolationMode.BICUBIC),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.5),
        RandomRotate90(),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])
    eval_tf = transforms.Compose([
        transforms.Resize((img_size, img_size), interpolation=InterpolationMode.BICUBIC),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])
    return train_tf, eval_tf


class EuroSATSplitDataset(Dataset):
    """Dataset backed strictly by data/splits.csv."""

    def __init__(self, rows: list[dict], raw_dir: Path, transform: transforms.Compose):
        self.rows = rows
        self.raw_dir = raw_dir
        self.transform = transform

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int):
        row = self.rows[idx]
        img_path = self.raw_dir / row["rel_path"]
        with Image.open(img_path) as img:
            rgb = img.convert("RGB")
            tensor = self.transform(rgb)
        return tensor, int(row["class_idx"]), row["image_id"]


def load_split_rows(split_name: str) -> list[dict]:
    rows: list[dict] = []
    with open(SPLITS_CSV, "r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["split"] == split_name:
                rows.append(row)
    return rows


def build_resnet18(num_classes: int = NUM_CLASSES, pretrained: bool = True) -> nn.Module:
    weights = models.ResNet18_Weights.IMAGENET1K_V1 if pretrained else None
    model = models.resnet18(weights=weights)
    model.fc = nn.Linear(model.fc.in_features, num_classes)
    return model


@torch.no_grad()
def predict_loader(model: nn.Module, loader: DataLoader, device: torch.device) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    model.eval()
    all_logits: list[np.ndarray] = []
    all_labels: list[np.ndarray] = []
    all_ids: list[str] = []

    use_amp = device.type == "cuda"
    for x, y, ids in loader:
        x = x.to(device, non_blocking=True)
        with torch.amp.autocast(device_type=device.type, enabled=use_amp):
            logits = model(x)
        all_logits.append(logits.float().cpu().numpy())
        all_labels.append(y.numpy())
        all_ids.extend(list(ids))

    logits_arr = np.vstack(all_logits).astype(np.float32)
    labels_arr = np.concatenate(all_labels).astype(np.int64)
    ids_arr = np.array(all_ids)
    return logits_arr, labels_arr, ids_arr


def softmax_np(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    ex = np.exp(shifted)
    return ex / np.sum(ex, axis=1, keepdims=True)


def train_resnet18(
    epochs: int = RESNET18_EPOCHS,
    batch_size: int = RESNET18_BATCH_SIZE,
    lr: float = RESNET18_LR,
    weight_decay: float = RESNET18_WEIGHT_DECAY,
    img_size: int = IMG_SIZE,
    num_workers: int = 2,
    force: bool = False,
) -> dict:
    ensure_dirs()
    seed_everything(SEED)
    best_ckpt = MODELS_DIR / "resnet18_best.pt"
    val_out = OUTPUTS_DIR / "resnet18_val_outputs.npz"
    test_out = OUTPUTS_DIR / "resnet18_test_outputs.npz"
    hist_out = OUTPUTS_DIR / "resnet18_history.json"

    if best_ckpt.exists() and val_out.exists() and test_out.exists() and hist_out.exists() and not force:
        print(f"[resnet18] Existing checkpoint and outputs found at {best_ckpt}; skipping training.")
        with open(hist_out, "r", encoding="utf-8") as f:
            return json.load(f)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    device_name = torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU"
    print(f"[resnet18] Device: {device} ({device_name}) | epochs={epochs} | bs={batch_size} | img={img_size}")

    train_tf, eval_tf = build_transforms(img_size=img_size)
    train_rows = load_split_rows("train")
    val_rows = load_split_rows("val")
    test_rows = load_split_rows("test")

    train_ds = EuroSATSplitDataset(train_rows, RAW_DIR, train_tf)
    val_ds = EuroSATSplitDataset(val_rows, RAW_DIR, eval_tf)
    test_ds = EuroSATSplitDataset(test_rows, RAW_DIR, eval_tf)

    pin = device.type == "cuda"
    train_loader = DataLoader(
        train_ds,
        batch_size=batch_size,
        shuffle=True,
        num_workers=num_workers,
        pin_memory=pin,
        drop_last=False,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=batch_size,
        shuffle=False,
        num_workers=num_workers,
        pin_memory=pin,
    )
    test_loader = DataLoader(
        test_ds,
        batch_size=batch_size,
        shuffle=False,
        num_workers=num_workers,
        pin_memory=pin,
    )

    model = build_resnet18(NUM_CLASSES, pretrained=True).to(device)
    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs)
    use_amp = device.type == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)

    history: list[dict] = []
    best_val_loss = float("inf")
    best_val_f1 = -1.0
    best_epoch = -1
    t_start = time.perf_counter()

    for epoch in range(1, epochs + 1):
        ep_t0 = time.perf_counter()
        model.train()
        train_loss_sum = 0.0
        train_correct = 0
        train_total = 0

        for x, y, _ids in train_loader:
            x = x.to(device, non_blocking=True)
            y = y.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast(device_type=device.type, enabled=use_amp):
                logits = model(x)
                loss = criterion(logits, y)
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()

            bs = y.size(0)
            train_loss_sum += float(loss.item()) * bs
            train_correct += int((logits.argmax(dim=1) == y).sum().item())
            train_total += bs

        scheduler.step()
        train_loss = train_loss_sum / max(1, train_total)
        train_acc = train_correct / max(1, train_total)

        # Evaluate strictly on val
        model.eval()
        val_loss_sum = 0.0
        val_total = 0
        val_preds: list[np.ndarray] = []
        val_trues: list[np.ndarray] = []
        with torch.no_grad():
            for x, y, _ids in val_loader:
                x = x.to(device, non_blocking=True)
                y = y.to(device, non_blocking=True)
                with torch.amp.autocast(device_type=device.type, enabled=use_amp):
                    logits = model(x)
                    loss = criterion(logits, y)
                bs = y.size(0)
                val_loss_sum += float(loss.item()) * bs
                val_total += bs
                val_preds.append(logits.argmax(dim=1).cpu().numpy())
                val_trues.append(y.cpu().numpy())

        val_loss = val_loss_sum / max(1, val_total)
        vp = np.concatenate(val_preds)
        vt = np.concatenate(val_trues)
        val_acc = float(np.mean(vp == vt))
        val_f1 = float(f1_score(vt, vp, average="macro"))
        lr_now = float(optimizer.param_groups[0]["lr"])
        ep_sec = time.perf_counter() - ep_t0

        is_best = (val_loss < best_val_loss) or (abs(val_loss - best_val_loss) < 1e-6 and val_f1 > best_val_f1)
        if is_best:
            best_val_loss = val_loss
            best_val_f1 = val_f1
            best_epoch = epoch
            torch.save(
                {
                    "epoch": epoch,
                    "model_name": "resnet18",
                    "classes": CLASSES,
                    "img_size": img_size,
                    "val_loss": val_loss,
                    "val_acc": val_acc,
                    "val_macro_f1": val_f1,
                    "state_dict": model.state_dict(),
                },
                best_ckpt,
            )

        rec = {
            "epoch": epoch,
            "train_loss": round(train_loss, 6),
            "train_acc": round(train_acc, 6),
            "val_loss": round(val_loss, 6),
            "val_acc": round(val_acc, 6),
            "val_macro_f1": round(val_f1, 6),
            "lr": round(lr_now, 8),
            "seconds": round(ep_sec, 2),
            "is_best": bool(is_best),
        }
        history.append(rec)
        flag = " *BEST*" if is_best else ""
        print(
            f"  Epoch {epoch:02d}/{epochs} | tr_loss={train_loss:.4f} tr_acc={train_acc:.4f} | "
            f"val_loss={val_loss:.4f} val_acc={val_acc:.4f} val_f1={val_f1:.4f} | {ep_sec:.1f}s{flag}"
        )

    total_seconds = time.perf_counter() - t_start

    # Reload best val-selected checkpoint and infer val + ONCE on test
    ckpt = torch.load(best_ckpt, map_location=device, weights_only=True)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()

    val_logits, val_labels, val_ids = predict_loader(model, val_loader, device)
    val_probs = softmax_np(val_logits).astype(np.float32)
    np.savez_compressed(val_out, logits=val_logits, probs=val_probs, labels=val_labels, image_ids=val_ids)

    test_logits, test_labels, test_ids = predict_loader(model, test_loader, device)
    test_probs = softmax_np(test_logits).astype(np.float32)
    np.savez_compressed(test_out, logits=test_logits, probs=test_probs, labels=test_labels, image_ids=test_ids)

    test_acc = float(np.mean(test_probs.argmax(axis=1) == test_labels))
    test_f1 = float(f1_score(test_labels, test_probs.argmax(axis=1), average="macro"))
    print(
        f"[resnet18] Finished in {total_seconds:.1f}s | Best epoch={best_epoch} (val_loss={best_val_loss:.4f}) | "
        f"Test Acc={test_acc:.4f} | Test Macro-F1={test_f1:.4f}"
    )

    summary = {
        "model": "ResNet18 (ImageNet1K_V1 pretrained)",
        "seed": SEED,
        "device": device_name,
        "img_size": img_size,
        "batch_size": batch_size,
        "epochs_total": epochs,
        "best_epoch": best_epoch,
        "best_val_loss": round(best_val_loss, 6),
        "best_val_macro_f1": round(best_val_f1, 6),
        "test_accuracy_raw": round(test_acc, 6),
        "test_macro_f1_raw": round(test_f1, 6),
        "total_train_seconds": round(total_seconds, 2),
        "optimizer": f"AdamW(lr={lr}, weight_decay={weight_decay})",
        "scheduler": f"CosineAnnealingLR(T_max={epochs})",
        "augmentations": ["HorizontalFlip", "VerticalFlip", "RandomRotate90"],
        "history": history,
    }
    with open(hist_out, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Fine-tune ResNet18 on EuroSAT RGB.")
    parser.add_argument("--epochs", type=int, default=RESNET18_EPOCHS)
    parser.add_argument("--batch-size", type=int, default=RESNET18_BATCH_SIZE)
    parser.add_argument("--lr", type=float, default=RESNET18_LR)
    parser.add_argument("--img-size", type=int, default=IMG_SIZE)
    parser.add_argument("--num-workers", type=int, default=2)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    train_resnet18(
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        img_size=args.img_size,
        num_workers=args.num_workers,
        force=args.force,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
