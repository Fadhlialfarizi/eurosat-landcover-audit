"""Generate Grad-CAM attribution overlays and curated audit gallery WebP assets."""

from __future__ import annotations

import json
import sys

import matplotlib
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from torchvision import transforms
from torchvision.transforms import InterpolationMode

from src.config import (
    CLASSES,
    DOCS_SAMPLES_DIR,
    IMAGENET_MEAN,
    IMAGENET_STD,
    IMG_SIZE,
    MODELS_DIR,
    NUM_CLASSES,
    OUTPUTS_DIR,
    RAW_DIR,
    SAMPLE_EXPORT_SIZE,
    WEBP_QUALITY,
    ensure_dirs,
)
from src.train_resnet18 import build_resnet18, load_split_rows

matplotlib.use("Agg")
CMAP = matplotlib.colormaps["inferno"]


class ResNetGradCAM:
    """Grad-CAM targeting layer4[-1] of ResNet18."""

    def __init__(self, model: torch.nn.Module):
        self.model = model
        self.model.eval()
        self.activations: torch.Tensor | None = None
        self.gradients: torch.Tensor | None = None
        target_layer = self.model.layer4[-1]
        self._fwd = target_layer.register_forward_hook(self._save_act)
        self._bwd = target_layer.register_full_backward_hook(self._save_grad)

    def _save_act(self, _module, _inp, out):
        self.activations = out.detach()

    def _save_grad(self, _module, _grad_in, grad_out):
        self.gradients = grad_out[0].detach()

    def remove(self) -> None:
        self._fwd.remove()
        self._bwd.remove()

    def compute(self, x: torch.Tensor, class_idx: int) -> np.ndarray:
        """Return normalized [H, W] float32 Grad-CAM map in [0, 1]."""
        self.model.zero_grad(set_to_none=True)
        logits = self.model(x)
        score = logits[0, class_idx]
        score.backward()

        assert self.activations is not None and self.gradients is not None
        weights = self.gradients.mean(dim=(2, 3), keepdim=True)
        cam = (weights * self.activations).sum(dim=1, keepdim=True)
        cam = F.relu(cam)
        cam = F.interpolate(cam, size=SAMPLE_EXPORT_SIZE, mode="bilinear", align_corners=False)
        cam_np = cam[0, 0].cpu().numpy()
        c_min, c_max = float(cam_np.min()), float(cam_np.max())
        if c_max - c_min > 1e-8:
            cam_np = (cam_np - c_min) / (c_max - c_min)
        else:
            cam_np = np.zeros_like(cam_np)
        return np.clip(cam_np, 0.0, 1.0).astype(np.float32)


def save_cam_rgba_webp(cam_01: np.ndarray, out_path) -> None:
    """Save RGBA WebP heatmap where alpha scales smoothly with activation intensity."""
    rgba = (CMAP(cam_01) * 255.0).round().astype(np.uint8)
    # Keep low activation pixels transparent so Sentinel-2 features stay legible underneath
    alpha = np.clip((cam_01 - 0.12) / 0.88, 0.0, 1.0)
    rgba[:, :, 3] = (alpha * 225.0).round().astype(np.uint8)
    img = Image.fromarray(rgba, mode="RGBA")
    img.save(out_path, format="WEBP", quality=WEBP_QUALITY)


def curate_sample_indices(
    labels: np.ndarray,
    probs: np.ndarray,
    mask_05: np.ndarray,
    max_misclassified: int = 120,
    max_uncertain: int = 40,
    correct_per_class: int = 3,
) -> tuple[list[int], dict[int, list[str]]]:
    """Deterministically curate misclassified, conformal-uncertain, and correct samples."""
    preds = probs.argmax(axis=1)
    sizes_05 = mask_05.sum(axis=1)
    confs = probs.max(axis=1)

    selected: dict[int, list[str]] = {}

    def add_idx(idx: int, tag: str) -> None:
        selected.setdefault(int(idx), [])
        if tag not in selected[int(idx)]:
            selected[int(idx)].append(tag)

    # 1. Misclassified: cover EVERY non-zero off-diagonal cell first, then highest-confidence mistakes
    mis_idxs = np.where(preds != labels)[0]
    if len(mis_idxs) <= max_misclassified:
        for i in mis_idxs:
            add_idx(int(i), "misclassified")
    else:
        cell_to_idxs: dict[tuple[int, int], list[int]] = {}
        for i in mis_idxs:
            cell_to_idxs.setdefault((int(labels[i]), int(preds[i])), []).append(int(i))
        # Ensure at least 1 sample per non-zero off-diagonal cell sorted by cell frequency desc
        ordered_cells = sorted(cell_to_idxs.items(), key=lambda kv: -len(kv[1]))
        chosen_mis: set[int] = set()
        for _cell, idxs in ordered_cells:
            if len(chosen_mis) >= max_misclassified:
                break
            best_i = max(idxs, key=lambda idx: float(confs[idx]))
            chosen_mis.add(best_i)
        # Fill remaining budget with highest-confidence / hardest mistakes
        remaining = sorted(
            (int(i) for i in mis_idxs if int(i) not in chosen_mis),
            key=lambda idx: float(confs[idx]),
            reverse=True,
        )
        for i in remaining:
            if len(chosen_mis) >= max_misclassified:
                break
            chosen_mis.add(i)
        for i in chosen_mis:
            add_idx(i, "misclassified")

    # 2. Uncertain (conformal set |C_0.05| > 1): prioritize largest sets / lowest margin
    unc_idxs = np.where(sizes_05 > 1)[0]
    # Include both correct-uncertain and misclassified-uncertain tags
    for i in unc_idxs:
        if int(i) in selected:
            add_idx(int(i), "uncertain")
    extra_unc = [int(i) for i in unc_idxs if int(i) not in selected]
    extra_unc.sort(key=lambda idx: (-int(sizes_05[idx]), float(confs[idx])))
    for i in extra_unc[:max_uncertain]:
        add_idx(i, "uncertain")

    # 3. Correct high-confidence anchors (3 per class = 30)
    for cls_i in range(NUM_CLASSES):
        corr_cls = np.where((labels == cls_i) & (preds == cls_i) & (sizes_05 == 1))[0]
        if len(corr_cls) == 0:
            corr_cls = np.where((labels == cls_i) & (preds == cls_i))[0]
        corr_sorted = corr_cls[np.argsort(probs[corr_cls, cls_i])[::-1]]
        for idx in corr_sorted[:correct_per_class]:
            add_idx(int(idx), "correct")

    # Ensure every remaining correct sample NOT tagged misclassified gets "correct" status
    for i, tags in selected.items():
        if preds[i] == labels[i] and "correct" not in tags:
            tags.append("correct")

    ordered_indices = sorted(selected.keys())
    return ordered_indices, selected


def run_gradcam_export() -> dict:
    ensure_dirs()
    # Clear stale sample images to avoid unused files bloating docs/assets
    for old_f in DOCS_SAMPLES_DIR.glob("*.webp"):
        old_f.unlink()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(MODELS_DIR / "resnet18_best.pt", map_location=device, weights_only=True)
    img_size = int(ckpt.get("img_size", IMG_SIZE))

    model = build_resnet18(NUM_CLASSES, pretrained=False).to(device)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    gradcam = ResNetGradCAM(model)

    cal_npz = np.load(OUTPUTS_DIR / "resnet18_calibrated_probs.npz", allow_pickle=False)
    conf_npz = np.load(OUTPUTS_DIR / "test_conformal_sets.npz", allow_pickle=False)
    probs = cal_npz["test_probs_cal"]
    labels = cal_npz["test_labels"]
    image_ids = cal_npz["test_image_ids"]
    mask_05 = conf_npz["mask_0_05"]
    mask_10 = conf_npz["mask_0_10"]

    test_rows = load_split_rows("test")
    id_to_row = {r["image_id"]: r for r in test_rows}

    selected_idxs, tags_map = curate_sample_indices(labels, probs, mask_05)
    print(f"[gradcam] Exporting Grad-CAM overlays for {len(selected_idxs)} curated test samples...")

    tf = transforms.Compose([
        transforms.Resize((img_size, img_size), interpolation=InterpolationMode.BICUBIC),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])

    samples_out: list[dict] = []
    for count, idx in enumerate(selected_idxs, start=1):
        img_id = str(image_ids[idx])
        row = id_to_row[img_id]
        true_idx = int(labels[idx])
        p_vec = probs[idx].astype(np.float64)
        # Re-normalize strictly to sum=1.0 within float rounding tolerance
        p_vec = np.clip(p_vec, 0.0, 1.0)
        p_vec = p_vec / max(1e-12, p_vec.sum())
        pred_idx = int(np.argmax(p_vec))

        with Image.open(RAW_DIR / row["rel_path"]) as img:
            rgb = img.convert("RGB")
            orig_big = rgb.resize(SAMPLE_EXPORT_SIZE, resample=Image.Resampling.BICUBIC)
            orig_name = f"{img_id}_orig.webp"
            orig_big.save(DOCS_SAMPLES_DIR / orig_name, format="WEBP", quality=WEBP_QUALITY)
            inp = tf(rgb).unsqueeze(0).to(device)

        cam_map = gradcam.compute(inp, pred_idx)
        cam_name = f"{img_id}_cam.webp"
        save_cam_rgba_webp(cam_map, DOCS_SAMPLES_DIR / cam_name)

        c05_indices = [int(i) for i in np.where(mask_05[idx])[0]]
        c10_indices = [int(i) for i in np.where(mask_10[idx])[0]]
        # Sort conformal sets by descending probability
        c05_indices.sort(key=lambda i: float(p_vec[i]), reverse=True)
        c10_indices.sort(key=lambda i: float(p_vec[i]), reverse=True)

        samples_out.append({
            "image_id": img_id,
            "true_idx": true_idx,
            "true_class": CLASSES[true_idx],
            "pred_idx": pred_idx,
            "pred_class": CLASSES[pred_idx],
            "is_correct": bool(true_idx == pred_idx),
            "confidence": round(float(p_vec[pred_idx]), 6),
            "true_prob": round(float(p_vec[true_idx]), 6),
            "probs": [round(float(v), 6) for v in p_vec],
            "conformal_05": [CLASSES[i] for i in c05_indices],
            "conformal_05_size": len(c05_indices),
            "conformal_05_covered": bool(true_idx in c05_indices),
            "conformal_10": [CLASSES[i] for i in c10_indices],
            "conformal_10_size": len(c10_indices),
            "conformal_10_covered": bool(true_idx in c10_indices),
            "tags": sorted(tags_map[idx]),
            "orig_url": f"assets/samples/{orig_name}",
            "cam_url": f"assets/samples/{cam_name}",
        })
        if count % 40 == 0 or count == len(selected_idxs):
            print(f"  {count}/{len(selected_idxs)} exported")

    gradcam.remove()
    payload = {
        "method": "Grad-CAM (ResNet18 layer4[-1], target=predicted class)",
        "total_test_images": int(len(labels)),
        "total_test_misclassified": int(np.sum(probs.argmax(axis=1) != labels)),
        "total_test_uncertain_05": int(np.sum(mask_05.sum(axis=1) > 1)),
        "exported_count": len(samples_out),
        "samples": samples_out,
    }
    out_path = OUTPUTS_DIR / "gradcam_samples.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    print(f"[gradcam] Saved {out_path} ({len(samples_out)} samples)")
    return payload


def main() -> int:
    run_gradcam_export()
    return 0


if __name__ == "__main__":
    sys.exit(main())
