"""Central configuration for the EuroSAT Land-Cover Audit pipeline."""

from __future__ import annotations

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
SPLITS_CSV = DATA_DIR / "splits.csv"
MODELS_DIR = ROOT_DIR / "models"
OUTPUTS_DIR = ROOT_DIR / "outputs"
DOCS_DIR = ROOT_DIR / "docs"
DOCS_DATA_DIR = DOCS_DIR / "data"
DOCS_ASSETS_DIR = DOCS_DIR / "assets"
DOCS_SAMPLES_DIR = DOCS_ASSETS_DIR / "samples"
DOCS_STRESS_DIR = DOCS_ASSETS_DIR / "stress"

SEED = 42

# Exact 10 EuroSAT RGB land-cover classes (alphabetical order matches ImageFolder)
CLASSES: list[str] = [
    "AnnualCrop",
    "Forest",
    "HerbaceousVegetation",
    "Highway",
    "Industrial",
    "Pasture",
    "PermanentCrop",
    "Residential",
    "River",
    "SeaLake",
]
CLASS_TO_IDX: dict[str, int] = {name: idx for idx, name in enumerate(CLASSES)}
NUM_CLASSES = len(CLASSES)

EXPECTED_TOTAL_IMAGES = 27000
EXPECTED_IMAGE_SIZE = (64, 64)
EXPECTED_CHANNELS = 3

# Stratified split ratios: train / val / test
SPLIT_RATIOS: tuple[float, float, float] = (0.70, 0.15, 0.15)
EXPECTED_SPLIT_COUNTS: dict[str, int] = {
    "train": 18900,
    "val": 4050,
    "test": 4050,
}

# Official EuroSAT RGB archive URLs (primary + fallback)
EUROSAT_URLS: list[str] = [
    "https://zenodo.org/records/7711810/files/EuroSAT_RGB.zip?download=1",
    "https://madm.dfki.de/files/sentinel/EuroSAT.zip",
]
EUROSAT_ZIP_PATH = RAW_DIR / "EuroSAT_RGB.zip"

# ResNet18 training & inference config
IMG_SIZE = 128
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)
RESNET18_BATCH_SIZE = 128
RESNET18_EPOCHS = 15
RESNET18_LR = 3e-4
RESNET18_WEIGHT_DECAY = 1e-4

# Statistical audit config
ECE_NUM_BINS = 15
CONFORMAL_ALPHAS: tuple[float, float] = (0.05, 0.10)

# Stress test corruptions (level 0 = clean, levels 1..4 = increasing severity)
STRESS_LEVELS: list[int] = [0, 1, 2, 3, 4]
STRESS_PARAMS: dict[str, dict[str, list[float]]] = {
    "fog_haze": {
        "beta": [0.0, 0.20, 0.40, 0.60, 0.78],
        "blur_sigma": [0.0, 0.4, 0.8, 1.2, 1.6],
        "airlight": [0.88, 0.88, 0.88, 0.88, 0.88],
    },
    "brightness_drop": {
        "factor": [1.0, 0.75, 0.55, 0.35, 0.20],
    },
    "gaussian_noise": {
        "sigma": [0.0, 0.04, 0.08, 0.14, 0.22],
    },
}

# Static web asset size budget
MAX_WEB_ASSETS_MB = 15.0
SAMPLE_EXPORT_SIZE = (192, 192)
WEBP_QUALITY = 84

# Human-readable class labels (EN / ID)
CLASS_LABELS: dict[str, dict[str, str]] = {
    "AnnualCrop": {"en": "Annual Crop", "id": "Tanaman Semusim"},
    "Forest": {"en": "Forest", "id": "Hutan"},
    "HerbaceousVegetation": {"en": "Herbaceous Vegetation", "id": "Vegetasi Herba"},
    "Highway": {"en": "Highway", "id": "Jalan Raya"},
    "Industrial": {"en": "Industrial", "id": "Kawasan Industri"},
    "Pasture": {"en": "Pasture", "id": "Padang Rumput"},
    "PermanentCrop": {"en": "Permanent Crop", "id": "Tanaman Tahunan"},
    "Residential": {"en": "Residential", "id": "Permukiman"},
    "River": {"en": "River", "id": "Sungai"},
    "SeaLake": {"en": "Sea / Lake", "id": "Laut / Danau"},
}


def ensure_dirs() -> None:
    """Create all required project output directories if missing."""
    for d in (
        DATA_DIR,
        RAW_DIR,
        MODELS_DIR,
        OUTPUTS_DIR,
        DOCS_DATA_DIR,
        DOCS_ASSETS_DIR,
        DOCS_SAMPLES_DIR,
        DOCS_STRESS_DIR,
    ):
        d.mkdir(parents=True, exist_ok=True)
