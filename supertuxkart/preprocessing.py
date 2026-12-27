"""Camera features for the SuperTuxKart linear steering policy."""

import cv2
import numpy as np


def extract_features(frame: np.ndarray) -> np.ndarray:
    """Convert an H×W×3 uint8 RGB frame to 1,425 CIELAB values and a bias.

    Pixels are ordered left to right, top to bottom, with L*, a*, b* together
    for each pixel. The returned float32 vector has shape (1426,).
    """
    if frame.ndim != 3 or frame.shape[2] != 3 or frame.size == 0:
        raise ValueError("Expected a nonempty RGB frame of shape (height, width, 3)")
    if frame.dtype != np.uint8:
        raise TypeError("Expected uint8 RGB values in [0, 255]")

    small = cv2.resize(frame, (25, 19), interpolation=cv2.INTER_AREA)
    # Float RGB in [0, 1] gives standard Lab units instead of OpenCV's byte encoding.
    rgb = small.astype(np.float32) / 255.0
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2Lab)
    return np.append(lab.ravel(), np.float32(1.0))
