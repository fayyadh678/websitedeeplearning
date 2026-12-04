from api.main import summarize_predictions
import unittest


class OccupancySummaryTests(unittest.TestCase):
    def test_counts_chair_overlapped_by_person_as_occupied(self):
        result = summarize_predictions([
            {"class": "Kursi", "x": 50, "y": 50, "width": 40, "height": 40},
            {"class": "Kursi", "x": 150, "y": 50, "width": 40, "height": 40},
            {"class": "Orang", "x": 50, "y": 50, "width": 20, "height": 20},
        ])

        self.assertEqual(result, {
            "chairs": 2,
            "people": 1,
            "occupied_estimate": 1,
            "available_estimate": 1,
        })


if __name__ == "__main__":
    unittest.main()
