import unittest

import numpy as np

from supertuxkart.preprocessing import extract_features


class PreprocessingTests(unittest.TestCase):
    def test_resize_rgb_order_and_bias(self):
        # Each 2×2 block becomes one pixel in the 25×19 image.
        frame = np.zeros((38, 50, 3), dtype=np.uint8)
        frame[:2, :2] = (255, 0, 0)
        frame[:2, 2:4] = (0, 0, 255)
        frame[2:4, :2] = (255, 255, 255)

        x = extract_features(frame)

        self.assertEqual(x.shape, (1426,))
        self.assertEqual(x.dtype, np.float32)
        self.assertEqual(x[-1], 1.0)
        lab = x[:-1].reshape(19, 25, 3)
        np.testing.assert_allclose(lab[0, 0], [53.24, 80.09, 67.20], atol=0.1)
        np.testing.assert_allclose(lab[0, 1], [32.30, 79.19, -107.86], atol=0.1)
        np.testing.assert_allclose(lab[1, 0], [100, 0, 0], atol=0.1)
        np.testing.assert_allclose(lab[-1, -1], [0, 0, 0], atol=0.1)

    def test_rejects_grayscale_and_unscaled_float_frames(self):
        with self.assertRaises(ValueError):
            extract_features(np.zeros((19, 25), dtype=np.uint8))
        with self.assertRaises(TypeError):
            extract_features(np.zeros((19, 25, 3), dtype=np.float32))
