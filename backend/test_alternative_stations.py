import unittest
import json
from planner import extract_alternative_stations, calculate_halt_minutes

class TestAlternativeStations(unittest.TestCase):
    def setUp(self):
        # Create a mock route list (similar to IRCTC format)
        self.mock_json_schedule = [
            {"stationCode": "TVC", "stationName": "TRIVANDRUM CNTL", "arrivalTime": "--", "departureTime": "14:15", "dayCount": 1, "distance": 0},
            {"stationCode": "QLN", "stationName": "KOLLAM JN", "arrivalTime": "15:10", "departureTime": "15:13", "dayCount": 1, "distance": 65}, # Halt 3 min (Major)
            {"stationCode": "KYJ", "stationName": "KAYANKULAM JN", "arrivalTime": "15:53", "departureTime": "15:55", "dayCount": 1, "distance": 105}, # Halt 2 min (Major)
            {"stationCode": "CNGR", "stationName": "CHENGANNUR", "arrivalTime": "16:13", "departureTime": "16:15", "dayCount": 1, "distance": 126}, # Halt 2 min (Major)
            {"stationCode": "TRVL", "stationName": "TIRUVALLA", "arrivalTime": "16:24", "departureTime": "16:25", "dayCount": 1, "distance": 135}, # Halt 1 min (Non-major)
            {"stationCode": "CGY", "stationName": "CHANGANASERI", "arrivalTime": "16:34", "departureTime": "16:35", "dayCount": 1, "distance": 143}, # Halt 1 min (Non-major)
            {"stationCode": "KTYM", "stationName": "KOTTAYAM", "arrivalTime": "17:05", "departureTime": "17:08", "dayCount": 1, "distance": 161}, # Halt 3 min (Major)
            {"stationCode": "ERN", "stationName": "ERNAKULAM TOWN", "arrivalTime": "18:30", "departureTime": "18:35", "dayCount": 1, "distance": 221}, # Halt 5 min (Major)
            {"stationCode": "AWY", "stationName": "ALUVA", "arrivalTime": "18:55", "departureTime": "18:57", "dayCount": 1, "distance": 238}, # Halt 2 min (Major)
            {"stationCode": "TCR", "stationName": "THRISUR", "arrivalTime": "19:47", "departureTime": "19:50", "dayCount": 1, "distance": 292}, # Halt 3 min (Major)
            {"stationCode": "PGT", "stationName": "PALAKKAD JN", "arrivalTime": "21:17", "departureTime": "21:20", "dayCount": 1, "distance": 367}, # Halt 3 min (Major)
            {"stationCode": "CBE", "stationName": "COIMBATORE JN", "arrivalTime": "22:50", "departureTime": "22:55", "dayCount": 1, "distance": 423}, # BOARDING STATION
            {"stationCode": "TUP", "stationName": "TIRUPPUR", "arrivalTime": "23:38", "departureTime": "23:40", "dayCount": 1, "distance": 474}, # Succeeding (+43 min) (Within 2.5h)
            {"stationCode": "ED", "stationName": "ERODE JN", "arrivalTime": "00:30", "departureTime": "00:35", "dayCount": 2, "distance": 524}, # Succeeding (+95 min) (Within 2.5h)
            {"stationCode": "SA", "stationName": "SALEM JN", "arrivalTime": "01:27", "departureTime": "01:30", "dayCount": 2, "distance": 584}, # Succeeding (+152 min) (Exceeds 2.5h)
            {"stationCode": "MAS", "stationName": "CHENNAI CENTRAL", "arrivalTime": "07:15", "departureTime": "--", "dayCount": 2, "distance": 930}
        ]

        self.mock_text_schedule = """
        1 TVC TRIVANDRUM CNTL 14:15 1
        2 QLN KOLLAM JN 15:10 15:13 1
        3 KYJ KAYANKULAM JN 15:53 15:55 1
        4 CNGR CHENGANNUR 16:13 16:15 1
        5 TRVL TIRUVALLA 16:24 16:25 1
        6 CGY CHANGANASERI 16:34 16:35 1
        7 KTYM KOTTAYAM 17:05 17:08 1
        8 ERN ERNAKULAM TOWN 18:30 18:35 1
        9 AWY ALUVA 18:55 18:57 1
        10 TCR THRISUR 19:47 19:50 1
        11 PGT PALAKKAD JN 21:17 21:20 1
        12 CBE COIMBATORE JN 22:50 22:55 1
        13 TUP TIRUPPUR 23:38 23:40 1
        14 ED ERODE JN 00:30 00:35 2
        15 SA SALEM JN 01:27 01:30 2
        16 MAS CHENNAI CENTRAL 07:15 2
        """

    def test_halt_calculation(self):
        self.assertEqual(calculate_halt_minutes("12:00", "12:05"), 5.0)
        self.assertEqual(calculate_halt_minutes("23:55", "00:05"), 10.0)
        self.assertEqual(calculate_halt_minutes("--", "12:00"), 0.0)

    def test_json_schedule_extraction(self):
        res = extract_alternative_stations("CBE", "MAS", self.mock_json_schedule)
        expected = ["TVC", "QLN", "KYJ", "CNGR", "KTYM", "ERN", "AWY", "TCR", "PGT", "TUP", "ED"]
        self.assertEqual(res, expected)

    def test_text_schedule_extraction(self):
        res = extract_alternative_stations("CBE", "MAS", self.mock_text_schedule)
        expected = ["TVC", "QLN", "KYJ", "CNGR", "KTYM", "ERN", "AWY", "TCR", "PGT", "TUP", "ED"]
        self.assertEqual(res, expected)

    def test_preceding_station_limit(self):
        extended_schedule = []
        for i in range(15):
            extended_schedule.append({
                "stationCode": f"ST{i}",
                "arrivalTime": "12:00",
                "departureTime": "12:05",
                "dayCount": 1,
                "distance": i * 10
            })
        extended_schedule.append({
            "stationCode": "CBE",
            "arrivalTime": "15:00",
            "departureTime": "15:05",
            "dayCount": 1,
            "distance": 200
        })
        extended_schedule.append({
            "stationCode": "MAS",
            "arrivalTime": "18:00",
            "departureTime": "--",
            "dayCount": 1,
            "distance": 400
        })

        res = extract_alternative_stations("CBE", "MAS", extended_schedule)
        expected_preceding = [f"ST{i}" for i in range(5, 15)]
        self.assertEqual(res, expected_preceding)

if __name__ == "__main__":
    unittest.main()
