import asyncio
import json
import sys
import requests
from datetime import datetime
from enum import Enum
from playwright.async_api import async_playwright

class IRCTCUrl(str, Enum):
    CHARTS_PORTAL = "https://www.irctc.co.in/online-charts/"
    SCHEDULE_ENQUIRY = "https://www.irctc.co.in/eticketing/protected/mapps1/trnscheduleenquiry"
    TRAIN_COMPOSITION = "https://www.irctc.co.in/online-charts/api/trainComposition"
    VACANT_BERTH = "https://www.irctc.co.in/online-charts/api/vacantBerth"

class Selector(str, Enum):
    TRAIN_INPUT = "input#react-select-4-input"
    STATION_INPUT = "input#react-select-5-input"
    GET_CHART_BUTTON = "button:has-text('Get Train Chart')"
    SCHEDULE_TEXT = "SCHEDULE"
    KEY_ESCAPE = "Escape"

# Define connection classifications and scores
SCORING_RULES = {
    "EXCELLENT": {"max_time": 30, "score": 100},
    "GOOD": {"max_time": 60, "score": 90},
    "ACCEPTABLE": {"max_time": 90, "score": 70},
    "NOT_RECOMMENDED": {"score": 40}
}

class TrainDiscoveryAgent:
    @staticmethod
    def fetch_trains(from_station: str, to_station: str) -> list[str]:
        print(f"--- Train Discovery Agent: Fetching trains from {from_station} to {to_station} ---")
        url = "https://erail.in/rail/getTrains.aspx"
        params = {
            "Station_From": from_station.upper().strip(),
            "Station_To": to_station.upper().strip(),
            "DataSource": "0",
            "Language": "0"
        }
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "*/*",
            "Referer": "https://erail.in/"
        }
        try:
            response = requests.get(url, params=params, headers=headers, timeout=10)
            if response.status_code != 200:
                print(f"Failed to fetch trains. HTTP Status: {response.status_code}")
                return []
            parts = response.text.split("^")
            if len(parts) <= 1:
                print("No trains found or invalid response.")
                return []
                
            trains = []
            for part in parts[1:]:
                subparts = part.split("~")
                if subparts:
                    train_no = subparts[0].strip()
                    if train_no.isdigit() and len(train_no) == 5:
                        trains.append(train_no)
            print(f"Discovered {len(trains)} trains: {trains}")
            return trains
        except Exception as e:
            print(f"Error fetching dynamic trains from eRail: {str(e)}")
            return []

    @staticmethod
    def fetch_trains_detail(from_station: str, to_station: str) -> dict:
        url = "https://erail.in/rail/getTrains.aspx"
        params = {
            "Station_From": from_station.upper().strip(),
            "Station_To": to_station.upper().strip(),
            "DataSource": "0",
            "Language": "0"
        }
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "*/*",
            "Referer": "https://erail.in/"
        }
        trains_map = {}
        try:
            response = requests.get(url, params=params, headers=headers, timeout=10)
            if response.status_code != 200:
                return {}
            parts = response.text.split("^")
            if len(parts) <= 1:
                return {}
                
            for part in parts[1:]:
                subparts = part.split("~")
                if subparts:
                    train_no = subparts[0].strip()
                    if train_no.isdigit() and len(train_no) == 5:
                        train_name = subparts[1].strip() if len(subparts) > 1 else ""
                        
                        classes = []
                        for sub in subparts:
                            if "|" in sub and (":::" in sub or "::" in sub):
                                class_segments = sub.split("|")
                                for seg in class_segments:
                                    if ":" in seg:
                                        cls_code = seg.split(":")[0].strip()
                                        if cls_code and cls_code not in classes and len(cls_code) <= 3 and cls_code.isalnum():
                                            classes.append(cls_code)
                        
                        trains_map[train_no] = {
                            "train_name": train_name,
                            "classes": classes
                        }
            return trains_map
        except Exception as e:
            print(f"Error in fetch_trains_detail: {e}")
            return {}

class AgentPipeline:
    def __init__(self, train_numbers, boarding, destination, date, preferred_class=None):
        self.train_numbers = train_numbers
        self.boarding = boarding.upper().strip()
        self.destination = destination.upper().strip()
        self.date = date  # Format YYYY-MM-DD
        self.preferred_class = preferred_class
        
        # Internal state/data model
        self.data_store = {} # train_number -> data model
        self.errors = {}
        
    async def run(self):
        print(f"--- Agent 1: Input Validation ---")
        self.validate_inputs()
        
        print(f"\n--- Launching Browser Context ---")
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                headless=False,
                args=["--disable-http2", "--disable-blink-features=AutomationControlled"]
            )
            context = await browser.new_context()
            page = await context.new_page()
            
            # Navigate to the origin to avoid CORS errors when calling fetch in evaluate()
            print(f"Navigating to origin {IRCTCUrl.CHARTS_PORTAL.value} ...")
            navigation_success = False
            for attempt in range(1, 3):
                try:
                    print(f"Navigation attempt {attempt}...")
                    await page.goto(IRCTCUrl.CHARTS_PORTAL.value, wait_until="load", timeout=30000)
                    await page.wait_for_timeout(5000)
                    navigation_success = True
                    break
                except Exception as e:
                    print(f"Navigation attempt {attempt} failed: {str(e)}")
                    if attempt == 2:
                        break
                    await page.wait_for_timeout(3000)
            
            if not navigation_success:
                print("Error: IRCTC Online Charts portal navigation timed out completely. Marking source as unavailable.")
                for train in self.train_numbers:
                    self.data_store[train] = {
                        "train_number": train,
                        "train_name": "",
                        "route": [],
                        "departure_time": "--",
                        "availability": [],
                        "combinations": [],
                        "best_combination": None,
                        "status": "IRCTC_SOURCE_UNAVAILABLE"
                    }
                await browser.close()
                return
            
            # --- Session Initialization via visual interaction ---
            print("Initializing session by performing one visual search...")
            try:
                # Use 22640 and ALLP for initialization as we know they are prepared
                init_train = "22640"
                init_station = "ALLP"
                
                # Focus and type Train Name/Number React-Select input
                train_input_selector = Selector.TRAIN_INPUT.value
                await page.wait_for_selector(train_input_selector, timeout=15000)
                await page.focus(train_input_selector)
                await page.keyboard.type(init_train)
                await page.wait_for_timeout(3000)
                await page.keyboard.press("ArrowDown")
                await page.wait_for_timeout(500)
                await page.keyboard.press("Enter")
                await page.wait_for_timeout(3000)
                
                # Focus and type Boarding Station React-Select input
                station_input_selector = Selector.STATION_INPUT.value
                await page.wait_for_selector(station_input_selector, timeout=15000)
                await page.focus(station_input_selector)
                await page.keyboard.type(init_station)
                await page.wait_for_timeout(3000)
                await page.keyboard.press("ArrowDown")
                await page.wait_for_timeout(500)
                await page.keyboard.press("Enter")
                await page.wait_for_timeout(2000)
                
                # Click Get Train Chart button
                button_selector = Selector.GET_CHART_BUTTON.value
                await page.click(button_selector, force=True)
                await page.wait_for_timeout(8000)
                
                # Click SCHEDULE to activate schedule enquiry cookies/headers
                class_buttons = await page.query_selector_all("button")
                for btn in class_buttons:
                    text = (await btn.inner_text()).strip()
                    if Selector.SCHEDULE_TEXT.value in text:
                        print("Clicking SCHEDULE button in UI to activate cookies...")
                        await btn.click(force=True)
                        await page.wait_for_timeout(4000)
                        break
                
                # Press Escape to close schedule popup
                await page.keyboard.press(Selector.KEY_ESCAPE.value)
                await page.wait_for_timeout(1000)
                print("Session initialized successfully!")
                
            except Exception as e:
                print(f"Warning during session initialization: {str(e)}")
                print("Will attempt fetch requests anyway...")
            
            # Helper to execute fetch calls in the browser context
            async def browser_fetch(url, method="GET", payload=None):
                js_fetch = """
                async ({ url, method, payload }) => {
                    try {
                        const options = {
                            method: method,
                            headers: {
                                'content-type': 'application/json',
                                'accept': 'application/json'
                            }
                        };
                        if (url.includes('trnscheduleenquiry')) {
                            options.headers['greq'] = new Date().getTime().toString();
                            options.headers['bmirak'] = 'webbm';
                        }
                        if (payload) {
                            options.body = JSON.stringify(payload);
                        }
                        const response = await fetch(url, options);
                        if (!response.ok) {
                            return { error: `HTTP ${response.status}`, status: response.status };
                        }
                        return { ok: true, data: await response.json() };
                    } catch (err) {
                        return { error: err.toString() };
                    }
                }
                """
                return await page.evaluate(js_fetch, {"url": url, "method": method, "payload": payload})

            for train in self.train_numbers:
                print(f"\n==========================================")
                print(f"Processing Train: {train}")
                print(f"==========================================")
                
                # Initialize data model for the train
                self.data_store[train] = {
                    "train_number": train,
                    "train_name": "",
                    "route": [],
                    "departure_time": "--",
                    "availability": [],
                    "combinations": [],
                    "best_combination": None,
                    "status": "SUCCESS"
                }
                
                # --- Agent 2: Train Route Agent ---
                print(f"-> Agent 2: Train Route Agent (Fetching Schedule)")
                schedule_url = f"{IRCTCUrl.SCHEDULE_ENQUIRY.value}/{train}"
                schedule_res = await browser_fetch(schedule_url, "GET")
                
                if "error" in schedule_res or not schedule_res.get("ok"):
                    print(f"Error fetching schedule: {schedule_res.get('error')}")
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                schedule_data = schedule_res["data"]
                train_name = schedule_data.get("trainName", "")
                self.data_store[train]["train_name"] = train_name
                
                # Extract station list and map details
                stations = schedule_data.get("stationList", [])
                if not stations:
                    print(f"No stations returned in route.")
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                route = []
                for st in stations:
                    route.append({
                        "station_code": st["stationCode"],
                        "station_name": st["stationName"],
                        "arrivalTime": st["arrivalTime"],
                        "departureTime": st["departureTime"],
                        "dayCount": int(st["dayCount"]),
                        "distance": int(st["distance"])
                    })
                self.data_store[train]["route"] = route
                
                # Find indices of boarding and destination stations
                station_codes = [s["station_code"] for s in route]
                if self.boarding not in station_codes or self.destination not in station_codes:
                    print(f"Train {train} route does not contain user boarding ({self.boarding}) or destination ({self.destination}) station.")
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                b_idx = station_codes.index(self.boarding)
                d_idx = station_codes.index(self.destination)
                
                if b_idx >= d_idx:
                    print(f"Invalid direction: Boarding station {self.boarding} occurs after destination {self.destination}.")
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                dep_time = route[b_idx]["departureTime"]
                self.data_store[train]["departure_time"] = dep_time
                
                train_source = route[0]["station_code"]
                print(f"Route verified: {train_name} ({len(route)} stations). Source: {train_source} | Boarding Departure: {dep_time}")
                
                # --- Agent 3: IRCTC Chart Navigation / Fetch Agent ---
                print(f"-> Agent 3: Chart Navigation (Fetching Composition)")
                comp_url = IRCTCUrl.TRAIN_COMPOSITION.value
                
                # Try user boarding station first, then fall back to train source station
                query_stations = [self.boarding, train_source]
                unique_query_stations = []
                for s in query_stations:
                    if s not in unique_query_stations:
                        unique_query_stations.append(s)
                
                comp_data = None
                chosen_query_station = None
                raw_vacancies = []
                last_error_status = "VACANCY_DATA_UNAVAILABLE"
                
                for q_station in unique_query_stations:
                    print(f"Trying composition query for boarding station: {q_station}")
                    comp_payload = {
                        "trainNo": train,
                        "jDate": self.date,
                        "boardingStation": q_station
                    }
                    comp_res = await browser_fetch(comp_url, "POST", comp_payload)
                    
                    if "error" in comp_res or not comp_res.get("ok"):
                        err = comp_res.get("error", "")
                        print(f"   Composition API query failed for {q_station}: {err}")
                        if "HTTP 400" in err or "HTTP 500" in err:
                            last_error_status = "VACANCY_DATA_UNAVAILABLE"
                        else:
                            last_error_status = "IRCTC_SOURCE_UNAVAILABLE"
                        continue
                        
                    data = comp_res["data"]
                    if data.get("error"):
                        print(f"   Composition API returned error for {q_station}: {data['error']}")
                        last_error_status = "VACANCY_DATA_UNAVAILABLE"
                        continue
                        
                    coaches = data.get("cdd", [])
                    if not coaches:
                        print(f"   No coaches returned for {q_station}")
                        last_error_status = "VACANCY_DATA_UNAVAILABLE"
                        continue
                        
                    # Successfully got composition
                    comp_data = data
                    chosen_query_station = q_station
                    print(f"   Successfully fetched composition for {q_station}.")
                    
                    # Extract classes present
                    classes_present = list(set([c["classCode"] for c in coaches]))
                    print(f"   Classes present: {classes_present}")
                    
                    # Extract remote and source stations from composition
                    remote_station = comp_data.get("remote", q_station)
                    train_source_station = comp_data.get("from", train_source)
                    
                    # Fetch vacancies for each class
                    vac_url = IRCTCUrl.VACANT_BERTH.value
                    cls_vacs_found = 0
                    
                    for cls in classes_present:
                        if self.preferred_class and cls != self.preferred_class:
                            continue
                            
                        print(f"      Fetching vacancies for class: {cls}")
                        vac_payload = {
                            "trainNo": train,
                            "boardingStation": q_station,
                            "remoteStation": remote_station,
                            "trainSourceStation": train_source_station,
                            "jDate": self.date,
                            "cls": cls,
                            "chartType": 2
                        }
                        
                        vac_res = await browser_fetch(vac_url, "POST", vac_payload)
                        if "error" in vac_res or not vac_res.get("ok"):
                            print(f"      Failed to fetch vacancies for {cls}: {vac_res.get('error')}")
                            continue
                            
                        cls_vacs = vac_res["data"].get("vbd", [])
                        if cls_vacs:
                            print(f"      Found {len(cls_vacs)} vacant berths in class {cls}")
                            cls_vacs_found += len(cls_vacs)
                            for v in cls_vacs:
                                v["class"] = cls # Ensure class is set
                                raw_vacancies.append(v)
                                
                    if cls_vacs_found > 0:
                        # Found vacancies, stop fallback loop
                        break
                    else:
                        print(f"   No vacant berths found for {q_station}. Trying next fallback station.")
                
                if not comp_data or not raw_vacancies:
                    print(f"No vacant berths found for train {train} (checked: {unique_query_stations}).")
                    self.data_store[train]["status"] = last_error_status
                    continue
                
                # --- Agent 4: Availability Extraction Agent ---
                print(f"-> Agent 4: Availability Extraction")
                extracted_segments = []
                
                for v in raw_vacancies:
                    v_from = v["from"]
                    v_to = v["to"]
                    
                    # Ensure stations exist in our route
                    if v_from not in station_codes or v_to not in station_codes:
                        continue
                    
                    vf_idx = station_codes.index(v_from)
                    vt_idx = station_codes.index(v_to)
                    
                    # Intersect the vacant segment with the user's requested journey segment
                    # Requested journey is [b_idx, d_idx]
                    # Vacancy is [vf_idx, vt_idx]
                    overlap_start_idx = max(vf_idx, b_idx)
                    overlap_end_idx = min(vt_idx, d_idx)
                    
                    if overlap_start_idx < overlap_end_idx:
                        # Overlap is valid!
                        o_from = station_codes[overlap_start_idx]
                        o_to = station_codes[overlap_end_idx]
                        
                        extracted_segments.append({
                            "train_number": train,
                            "train_name": train_name,
                            "coach": v["coachName"],
                            "class": v["class"],
                            "from_station": o_from,
                            "to_station": o_to,
                            "from_station_index": overlap_start_idx,
                            "to_station_index": overlap_end_idx,
                            "departure_time": route[overlap_start_idx]["departureTime"],
                            "arrival_time": route[overlap_end_idx]["arrivalTime"],
                            "departure_day": route[overlap_start_idx]["dayCount"],
                            "arrival_day": route[overlap_end_idx]["dayCount"],
                            "vacancy_count": 1,
                            "availability_status": "AVAILABLE"
                        })
                
                # Aggregate identical segments (same coach, class, from, to)
                aggregated = {}
                for seg in extracted_segments:
                    key = (seg["coach"], seg["class"], seg["from_station"], seg["to_station"])
                    if key not in aggregated:
                        aggregated[key] = seg
                    else:
                        aggregated[key]["vacancy_count"] += 1
                        
                self.data_store[train]["availability"] = list(aggregated.values())
                print(f"Extracted and normalized {len(self.data_store[train]['availability'])} unique available segments.")
                
                # --- Agent 5: Same-Train Combination Agent ---
                print(f"-> Agent 5: Same-Train Combinations")
                avail = self.data_store[train]["availability"]
                combinations = []
                
                # Check for direct single-segment tickets covering the entire journey
                for seg in avail:
                    if seg["from_station"] == self.boarding and seg["to_station"] == self.destination:
                        combinations.append({
                            "train_number": train,
                            "departure_time": seg["departure_time"],
                            "segment_1": {
                                "class": seg["class"],
                                "coach": seg["coach"],
                                "from": seg["from_station"],
                                "to": seg["to_station"],
                                "vacancy": seg["vacancy_count"]
                            },
                            "segment_2": None,
                            "gap_station_from": seg["to_station"],
                            "gap_station_to": seg["to_station"],
                            "intermediate_station_count": 0,
                            "gap_duration_minutes": 0,
                            "classification": "DIRECT",
                            "score": 110,
                            "confidence": "HIGH"
                        })
                
                # Helper to convert HH:MM and dayCount to absolute minutes
                def get_minutes(time_str, day_count):
                    try:
                        h, m = map(int, time_str.split(":"))
                        return (day_count - 1) * 1440 + h * 60 + m
                    except:
                        return 0

                for i in range(len(avail)):
                    for j in range(len(avail)):
                        seg_a = avail[i]
                        seg_b = avail[j]
                        
                        # Rule 1: Same train (implicit in loop)
                        # Rule 2: Correct Direction and full journey coverage:
                        # Ticket 1 must start at the boarding station, and Ticket 2 must end at the destination station.
                        if seg_a["from_station"] == self.boarding and seg_b["to_station"] == self.destination:
                            if seg_b["from_station_index"] >= seg_a["to_station_index"]:
                                # Rule 3: Overlapping segments (handled by >= check above, B_from >= A_to)
                                station_gap = seg_b["from_station_index"] - seg_a["to_station_index"]
                                intermediate_stations = max(0, station_gap - 1)
                                
                                # Calculate time gap
                                a_to_min = get_minutes(seg_a["arrival_time"], seg_a["arrival_day"])
                                b_from_min = get_minutes(seg_b["departure_time"], seg_b["departure_day"])
                                time_gap = b_from_min - a_to_min
                                
                                # Create combination record
                                combinations.append({
                                    "train_number": train,
                                    "departure_time": seg_a["departure_time"],
                                    "segment_1": {
                                        "class": seg_a["class"],
                                        "coach": seg_a["coach"],
                                        "from": seg_a["from_station"],
                                        "to": seg_a["to_station"],
                                        "vacancy": seg_a["vacancy_count"]
                                    },
                                    "segment_2": {
                                        "class": seg_b["class"],
                                        "coach": seg_b["coach"],
                                        "from": seg_b["from_station"],
                                        "to": seg_b["to_station"],
                                        "vacancy": seg_b["vacancy_count"]
                                    },
                                    "gap_station_from": seg_a["to_station"],
                                    "gap_station_to": seg_b["from_station"],
                                    "intermediate_station_count": intermediate_stations,
                                    "gap_duration_minutes": time_gap,
                                    "classification": "",
                                    "score": 0,
                                    "confidence": "HIGH"
                                })
                            
                # --- Agent 6: Combination Scoring Agent ---
                print(f"-> Agent 6: Combination Scoring")
                for c in combinations:
                    if c["classification"] == "DIRECT":
                        continue
                    tg = c["gap_duration_minutes"]
                    isc = c["intermediate_station_count"]
                    
                    if tg <= SCORING_RULES["EXCELLENT"]["max_time"] and isc <= 1:
                        c["classification"] = "EXCELLENT"
                        c["score"] = SCORING_RULES["EXCELLENT"]["score"]
                    elif tg <= SCORING_RULES["GOOD"]["max_time"]:
                        c["classification"] = "GOOD"
                        c["score"] = SCORING_RULES["GOOD"]["score"]
                    elif tg <= SCORING_RULES["ACCEPTABLE"]["max_time"]:
                        c["classification"] = "ACCEPTABLE"
                        c["score"] = SCORING_RULES["ACCEPTABLE"]["score"]
                    else:
                        c["classification"] = "NOT_RECOMMENDED"
                        c["score"] = max(10, SCORING_RULES["NOT_RECOMMENDED"]["score"] - (tg - 90) // 10)
                        
                self.data_store[train]["combinations"] = combinations
                print(f"Scored {len(combinations)} possible combinations.")
                
                # --- Agent 7: Booking Strategy Agent ---
                print(f"-> Agent 7: Booking Strategy")
                # Exclude NOT_RECOMMENDED combinations from active booking recommendations unless needed
                self.data_store[train]["combinations"] = [c for c in combinations if c["classification"] != "NOT_RECOMMENDED"]
                
                # --- Agent 8: Verification Agent ---
                print(f"-> Agent 8: Verification")
                verified_combinations = []
                for c in self.data_store[train]["combinations"]:
                    if c["segment_2"] is None:
                        # Direct ticket verification
                        idx_a_from = station_codes.index(c["segment_1"]["from"])
                        idx_a_to = station_codes.index(c["segment_1"]["to"])
                        is_valid = (
                            idx_a_from == b_idx and
                            idx_a_to == d_idx and
                            c["segment_1"]["vacancy"] > 0
                        )
                    else:
                        # 2-segment connection verification
                        idx_a_from = station_codes.index(c["segment_1"]["from"])
                        idx_a_to = station_codes.index(c["segment_1"]["to"])
                        idx_b_from = station_codes.index(c["segment_2"]["from"])
                        idx_b_to = station_codes.index(c["segment_2"]["to"])
                        is_valid = (
                            idx_a_from == b_idx and
                            idx_b_to == d_idx and
                            idx_a_from < idx_a_to <= idx_b_from < idx_b_to and
                            c["segment_1"]["vacancy"] > 0 and
                            c["segment_2"]["vacancy"] > 0
                        )
                    
                    if is_valid:
                        verified_combinations.append(c)
                    else:
                        c["classification"] = "UNVERIFIED"
                        
                self.data_store[train]["combinations"] = verified_combinations
                
                # --- Agent 9: Final Ranking Agent (Local for train) ---
                print(f"-> Agent 9: Ranking")
                # Sort combinations: Score DESC, Time Gap ASC, Vacancies DESC
                verified_combinations.sort(key=lambda x: (
                    -x["score"], 
                    x["gap_duration_minutes"], 
                    -(x["segment_1"]["vacancy"] + (x["segment_2"]["vacancy"] if x["segment_2"] is not None else 0))
                ))
                self.data_store[train]["combinations"] = verified_combinations
                if verified_combinations:
                    self.data_store[train]["best_combination"] = verified_combinations[0]
                    best = verified_combinations[0]
                    if best["segment_2"] is None:
                        print(f"Best connection found: DIRECT {best['segment_1']['from']}->{best['segment_1']['to']}")
                    else:
                        print(f"Best combination found: {best['segment_1']['from']}->{best['segment_1']['to']} and {best['segment_2']['from']}->{best['segment_2']['to']}")
                else:
                    print("No practical combinations found.")
                    
            await browser.close()
            
        print(f"\n--- Agent 10: Final Report Generation ---")
        self.generate_report()

    async def run_route_only(self):
        self.validate_inputs()
        
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                headless=False,
                args=["--disable-http2", "--disable-blink-features=AutomationControlled"]
            )
            context = await browser.new_context()
            page = await context.new_page()
            
            # Navigate to the origin
            navigation_success = False
            for attempt in range(1, 3):
                try:
                    await page.goto(IRCTCUrl.CHARTS_PORTAL.value, wait_until="load", timeout=30000)
                    await page.wait_for_timeout(3000)
                    navigation_success = True
                    break
                except Exception as e:
                    print(f"Navigation attempt {attempt} failed: {str(e)}")
                    if attempt == 2:
                        break
                    await page.wait_for_timeout(2000)
            
            if not navigation_success:
                print("Error: IRCTC Online Charts portal navigation timed out completely.")
                for train in self.train_numbers:
                    self.data_store[train] = {
                        "train_number": train,
                        "train_name": "",
                        "route": [],
                        "status": "IRCTC_SOURCE_UNAVAILABLE"
                    }
                await browser.close()
                return

            # Helper to execute fetch calls in the browser context
            async def browser_fetch(url, method="GET", payload=None):
                js_fetch = """
                async ({ url, method, payload }) => {
                    try {
                        const options = {
                            method: method,
                            headers: {
                                'content-type': 'application/json',
                                'accept': 'application/json'
                            }
                        };
                        if (url.includes('trnscheduleenquiry')) {
                            options.headers['greq'] = new Date().getTime().toString();
                            options.headers['bmirak'] = 'webbm';
                        }
                        if (payload) {
                            options.body = JSON.stringify(payload);
                        }
                        const response = await fetch(url, options);
                        if (!response.ok) {
                            return { error: `HTTP ${response.status}`, status: response.status };
                        }
                        return { ok: true, data: await response.json() };
                     } catch (err) {
                        return { error: err.toString() };
                     }
                }
                """
                return await page.evaluate(js_fetch, {"url": url, "method": method, "payload": payload})

            for train in self.train_numbers:
                self.data_store[train] = {
                    "train_number": train,
                    "train_name": "",
                    "route": [],
                    "status": "SUCCESS"
                }
                schedule_url = f"{IRCTCUrl.SCHEDULE_ENQUIRY.value}/{train}"
                schedule_res = await browser_fetch(schedule_url, "GET")
                
                if "error" in schedule_res or not schedule_res.get("ok"):
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                schedule_data = schedule_res["data"]
                self.data_store[train]["train_name"] = schedule_data.get("trainName", "")
                
                stations = schedule_data.get("stationList", [])
                if not stations:
                    self.data_store[train]["status"] = "ROUTE_VERIFICATION_FAILED"
                    continue
                
                route = []
                for st in stations:
                    route.append({
                        "station_code": st["stationCode"],
                        "station_name": st["stationName"],
                        "arrivalTime": st["arrivalTime"],
                        "departureTime": st["departureTime"],
                        "dayCount": int(st["dayCount"]),
                        "distance": int(st["distance"])
                    })
                self.data_store[train]["route"] = route

            await browser.close()
            
    def validate_inputs(self):
        if not self.train_numbers:
            raise ValueError("Train numbers list is empty.")
        if not self.boarding or not self.destination:
            raise ValueError("Boarding and Destination stations must be supplied.")
        try:
            datetime.strptime(self.date, "%Y-%m-%d")
        except ValueError:
            raise ValueError(f"Invalid journey date format: '{self.date}'. Must be YYYY-MM-DD.")
            
    def generate_report(self):
        # Gather all combinations from all trains
        all_recs = []
        exclusions = []
        
        for train, store in self.data_store.items():
            if store["status"] != "SUCCESS":
                exclusions.append({
                    "train_number": train,
                    "train_name": store["train_name"] or "Unknown",
                    "reason": store["status"]
                })
                continue
                
            combs = store["combinations"]
            for c in combs:
                all_recs.append(c)
                
            # If no combinations but train has status SUCCESS, explain why
            if not combs:
                exclusions.append({
                    "train_number": train,
                    "train_name": store["train_name"],
                    "reason": "NO_PRACTICAL_COMBINATIONS_FOUND"
                })
                
        # Sort all recommendations globally
        class_rank = {"DIRECT": 4, "EXCELLENT": 3, "GOOD": 2, "ACCEPTABLE": 1}
        all_recs.sort(key=lambda x: (
            -class_rank.get(x["classification"], 0),
            x["gap_duration_minutes"],
            -x["score"],
            -(x["segment_1"]["vacancy"] + (x["segment_2"]["vacancy"] if x["segment_2"] is not None else 0)),
            x["intermediate_station_count"]
        ))
        
        # Format Summary Table
        print("\n# SAME-TRAIN CONNECTION AUTOMATION REPORT")
        print(f"Boarding: **{self.boarding}** | Destination: **{self.destination}** | Date: **{self.date}**\n")
        
        print("### Connection Summary Table")
        print("| Rank | Train | Train Name | Segment 1 | Class | Segment 2 | Class | Gap | Intermediate Stations | Vacancy | Recommendation |")
        print("|---|---|---|---|---|---|---|---|---|---|---|")
        
        for rank, rec in enumerate(all_recs, 1):
            t_num = rec["train_number"]
            t_name = self.data_store[t_num]["train_name"]
            seg1_str = f"{rec['segment_1']['from']} → {rec['segment_1']['to']}"
            if rec["segment_2"] is None:
                seg2_str = "N/A (Direct)"
                cls2_str = "N/A"
                vac_str = f"{rec['segment_1']['vacancy']} (Direct)"
            else:
                seg2_str = f"{rec['segment_2']['from']} → {rec['segment_2']['to']}"
                cls2_str = rec['segment_2']['class']
                vac_str = f"{rec['segment_1']['vacancy']} + {rec['segment_2']['vacancy']}"
            gap_str = f"{rec['gap_duration_minutes']} min"
            
            print(f"| {rank} | {t_num} | {t_name} | {seg1_str} | {rec['segment_1']['class']} | {seg2_str} | {cls2_str} | {gap_str} | {rec['intermediate_station_count']} | {vac_str} | **{rec['classification']}** |")
            
        print("\n### Detailed Recommendations")
        for rank, rec in enumerate(all_recs, 1):
            t_num = rec["train_number"]
            t_name = self.data_store[t_num]["train_name"]
            route_str = " → ".join([s["station_code"] for s in self.data_store[t_num]["route"]])
            
            print(f"\n#### {rank}. Train: {t_num} ({t_name})")
            print(f"**Route:** {route_str}")
            if rec["segment_2"] is None:
                print(f"\n*Recommended Direct Ticket:*")
                print(f"- **Direct Ticket** (Class: {rec['segment_1']['class']} | Coach: {rec['segment_1']['coach']}): {rec['segment_1']['from']} → {rec['segment_1']['to']} (Vacancy: {rec['segment_1']['vacancy']})")
                print(f"  - Classification: **{rec['classification']}** | Score: {rec['score']}")
                print(f"**Reason/Strategy:** A direct ticket is available on the train for your entire journey. No seat switches or layovers are required!")
            else:
                print(f"\n*Recommended Same-Train Combination:*")
                print(f"- **Ticket 1** (Class: {rec['segment_1']['class']} | Coach: {rec['segment_1']['coach']}): {rec['segment_1']['from']} → {rec['segment_1']['to']} (Vacancy: {rec['segment_1']['vacancy']})")
                print(f"- **Ticket 2** (Class: {rec['segment_2']['class']} | Coach: {rec['segment_2']['coach']}): {rec['segment_2']['from']} → {rec['segment_2']['to']} (Vacancy: {rec['segment_2']['vacancy']})")
                print(f"- **Connection Details:** End of Ticket 1: {rec['segment_1']['to']} | Start of Ticket 2: {rec['segment_2']['from']}")
                print(f"  - Time Gap: {rec['gap_duration_minutes']} minutes | Intermediate stations: {rec['intermediate_station_count']}")
                print(f"  - Classification: **{rec['classification']}** | Score: {rec['score']}")
                print(f"**Reason/Strategy:** This combination allows you to travel on the same train by switching from Coach {rec['segment_1']['coach']} to Coach {rec['segment_2']['coach']}. The transition gap is {rec['gap_duration_minutes']} minutes with {rec['intermediate_station_count']} intermediate stations, making it highly practical to book as two separate reservations.")
            
        print("\n### Excluded Results")
        for ex in exclusions:
            reason_map = {
                "ROUTE_VERIFICATION_FAILED": "Route verification failed. Train schedule is not available or stations do not match.",
                "VACANCY_DATA_UNAVAILABLE": "Vacancy data unavailable. Chart not prepared yet or no empty seats found.",
                "IRCTC_SOURCE_UNAVAILABLE": "IRCTC source unavailable or blocked.",
                "NO_PRACTICAL_COMBINATIONS_FOUND": "No same-train combination fits the <= 90-minute gap threshold."
            }
            reason_desc = reason_map.get(ex["reason"], ex["reason"])
            print(f"- **Train {ex['train_number']}** ({ex['train_name']}): Excluded. {reason_desc}")

def calculate_halt_minutes(arr: str, dep: str) -> float:
    if arr == "--" or dep == "--" or not arr or not dep:
        return 0.0
    try:
        arr_h, arr_m = map(int, arr.split(":"))
        dep_h, dep_m = map(int, dep.split(":"))
        arr_min = arr_h * 60 + arr_m
        dep_min = dep_h * 60 + dep_m
        if dep_min >= arr_min:
            return float(dep_min - arr_min)
        else:
            return float((dep_min + 1440) - arr_min)
    except Exception:
        return 0.0

def get_minutes_from_time_str(time_str: str, day_count: int) -> int:
    try:
        parts = time_str.split(":")
        h = int(parts[0])
        m = int(parts[1])
        return (day_count - 1) * 1440 + h * 60 + m
    except:
        return 0

def extract_alternative_stations(current_boarding: str, destination: str, train_schedule: any) -> list[str]:
    import re
    import json
    
    current_boarding = current_boarding.upper().strip()
    destination = destination.upper().strip()
    
    stations = []
    
    # 1. Parse Train_Schedule input
    if isinstance(train_schedule, str):
        cleaned = train_schedule.strip()
        if (cleaned.startswith('[') and cleaned.endswith(']')) or (cleaned.startswith('{') and cleaned.endswith('}')):
            try:
                train_schedule = json.loads(cleaned)
            except Exception:
                pass
                
    if isinstance(train_schedule, dict):
        for key in ["stationList", "stations", "route", "schedule"]:
            if key in train_schedule and isinstance(train_schedule[key], list):
                train_schedule = train_schedule[key]
                break
                
    if isinstance(train_schedule, list):
        for item in train_schedule:
            if isinstance(item, dict):
                code = item.get("stationCode") or item.get("station_code") or item.get("code")
                arr = item.get("arrivalTime") or item.get("arrival_time") or item.get("arr") or "--"
                dep = item.get("departureTime") or item.get("departure_time") or item.get("dep") or "--"
                day = item.get("dayCount") or item.get("day_count") or item.get("day") or 1
                dist = item.get("distance") or item.get("dist") or 0.0
                
                if code:
                    stations.append({
                        "station_code": str(code).upper().strip(),
                        "arrival_time": arr,
                        "departure_time": dep,
                        "day_count": int(day),
                        "distance": float(dist) if dist else 0.0,
                        "halt_minutes": calculate_halt_minutes(arr, dep)
                    })
            elif isinstance(item, str):
                stations.append({
                    "station_code": item.upper().strip(),
                    "arrival_time": "--",
                    "departure_time": "--",
                    "day_count": 1,
                    "distance": 0.0,
                    "halt_minutes": 0.0
                })
    elif isinstance(train_schedule, str):
        lines = train_schedule.splitlines()
        for line in lines:
            line = line.strip()
            if not line:
                continue
            times = re.findall(r'\b\d{2}:\d{2}\b', line)
            codes = re.findall(r'\b[a-zA-Z]{2,6}\b', line)
            codes = [c.upper() for c in codes if c.lower() not in ["arr", "dep", "time", "day", "dist", "distance"]]
            
            if codes:
                code = codes[0]
                arr = "--"
                dep = "--"
                if len(times) >= 2:
                    arr = times[0]
                    dep = times[1]
                elif len(times) == 1:
                    dep = times[0]
                
                nums = re.findall(r'\b\d+\b', line)
                day = 1
                dist = 0.0
                time_nums = []
                for t in times:
                    time_nums.extend(t.split(":"))
                remaining_nums = [n for n in nums if n not in time_nums]
                if remaining_nums:
                    if len(remaining_nums) >= 1:
                        val = int(remaining_nums[-1])
                        if val > 10:
                            dist = float(val)
                            if len(remaining_nums) >= 2:
                                day = int(remaining_nums[-2])
                        else:
                            day = val
                
                stations.append({
                    "station_code": code,
                    "arrival_time": arr,
                    "departure_time": dep,
                    "day_count": day,
                    "distance": dist,
                    "halt_minutes": calculate_halt_minutes(arr, dep)
                })

    # Rule 1: Identify index of Current_Boarding station
    station_codes = [s["station_code"] for s in stations]
    if current_boarding not in station_codes:
        return []
        
    b_idx = station_codes.index(current_boarding)
    
    # Rule 2: Extract exactly 3 to 10 major stations before Current_Boarding
    preceding_stations = stations[:b_idx]
    
    major_preceding = []
    non_major_preceding = []
    
    for idx, st in enumerate(preceding_stations):
        if idx == 0 or st["halt_minutes"] >= 2.0:
            major_preceding.append(st)
        else:
            non_major_preceding.append(st)
            
    major_preceding_sorted = sorted(major_preceding, key=lambda x: station_codes.index(x["station_code"]), reverse=True)
    
    selected_preceding = []
    if len(major_preceding) >= 3:
        selected_preceding = major_preceding_sorted[:10]
    else:
        selected_preceding = list(major_preceding)
        needed = 3 - len(selected_preceding)
        non_major_preceding_sorted = sorted(non_major_preceding, key=lambda x: station_codes.index(x["station_code"]), reverse=True)
        selected_preceding.extend(non_major_preceding_sorted[:needed])
        
        if len(selected_preceding) < 3:
            remaining = [s for s in preceding_stations if s not in selected_preceding]
            remaining_sorted = sorted(remaining, key=lambda x: station_codes.index(x["station_code"]), reverse=True)
            selected_preceding.extend(remaining_sorted[:(3 - len(selected_preceding))])
            
        selected_preceding = selected_preceding[:10]

    # Also try the stations next to the boarding station (within 2.5 hours travel time)
    succeeding_stations = stations[b_idx+1:]
    boarding_station = stations[b_idx]
    
    selected_succeeding = []
    b_dep_min = get_minutes_from_time_str(boarding_station["departure_time"], boarding_station["day_count"])
    
    for st in succeeding_stations:
        st_arr_min = get_minutes_from_time_str(st["arrival_time"], st["day_count"])
        
        if b_dep_min > 0 and st_arr_min > 0:
            travel_time = st_arr_min - b_dep_min
            if 0 < travel_time <= 150:
                selected_succeeding.append(st)
        elif boarding_station["distance"] > 0 and st["distance"] > 0:
            dist_diff = st["distance"] - boarding_station["distance"]
            if 0 < dist_diff <= 150.0:
                selected_succeeding.append(st)
        else:
            st_idx = station_codes.index(st["station_code"])
            if 0 < (st_idx - b_idx) <= 2:
                selected_succeeding.append(st)
                
    combined_stations = selected_preceding + selected_succeeding
    combined_stations.sort(key=lambda x: station_codes.index(x["station_code"]))
    
    seen = set()
    result_codes = []
    for st in combined_stations:
        code = st["station_code"]
        if code not in seen and code != current_boarding:
            seen.add(code)
            result_codes.append(code)
            
    return result_codes

def build_alternative_options(boarding: str, destination: str, route: list, train_no: str, train_name: str, classes: list[str] = None, availability: list = None) -> list[dict]:
    import json
    
    boarding = boarding.upper().strip()
    destination = destination.upper().strip()
    
    if classes is None:
        classes = ["1A", "2A", "3A", "SL", "3E", "CC", "2S"]
        
    parsed_route = []
    if isinstance(route, str):
        cleaned = route.strip()
        if (cleaned.startswith('[') and cleaned.endswith(']')) or (cleaned.startswith('{') and cleaned.endswith('}')):
            try:
                route = json.loads(cleaned)
            except Exception:
                pass
                
    if isinstance(route, dict):
        for key in ["stationList", "stations", "route", "schedule"]:
            if key in route and isinstance(route[key], list):
                route = route[key]
                break
                
    if isinstance(route, list):
        for item in route:
            if isinstance(item, dict):
                code = item.get("stationCode") or item.get("station_code") or item.get("code")
                arr = item.get("arrivalTime") or item.get("arrival_time") or item.get("arr") or "--"
                dep = item.get("departureTime") or item.get("departure_time") or item.get("dep") or "--"
                day = item.get("dayCount") or item.get("day_count") or item.get("day") or 1
                dist = item.get("distance") or item.get("dist") or 0.0
                
                if code:
                    parsed_route.append({
                        "station_code": str(code).upper().strip(),
                        "arrivalTime": arr,
                        "departureTime": dep,
                        "dayCount": int(day),
                        "distance": float(dist) if dist else 0.0
                    })
            elif isinstance(item, str):
                parsed_route.append({
                    "station_code": item.upper().strip(),
                    "arrivalTime": "--",
                    "departureTime": "--",
                    "dayCount": 1,
                    "distance": 0.0
                })
                
    route = parsed_route

    alt_codes = extract_alternative_stations(boarding, destination, route)
    
    station_codes = [s["station_code"] for s in route]
    if boarding not in station_codes or destination not in station_codes:
        return []
        
    b_idx = station_codes.index(boarding)
    d_idx = station_codes.index(destination)
    
    boarding_station = route[b_idx]
    destination_station = route[d_idx]
    
    options = []
    
    for code in alt_codes:
        if code not in station_codes:
            continue
        idx = station_codes.index(code)
        
        vacancy_status = "UNKNOWN"
        vacancy_details = "Live check not performed."
        
        if availability is not None:
            if idx < b_idx:
                matches = [s for s in availability if s["from_station"] == code and s["to_station"] == destination]
                if matches:
                    vacancy_status = "AVAILABLE"
                    vacancy_details = ", ".join([f"{m['class']}: {m['vacancy_count']} seats" for m in matches])
                else:
                    vacancy_status = "WL/REGRET"
                    vacancy_details = "No vacant berths found from this preceding station."
            elif b_idx < idx < d_idx:
                seg1_matches = [s for s in availability if s["from_station"] == boarding and s["to_station"] == code]
                seg2_matches = [s for s in availability if s["from_station"] == code and s["to_station"] == destination]
                
                available_splits = []
                for cls in classes:
                    s1 = next((s for s in seg1_matches if s["class"] == cls), None)
                    s2 = next((s for s in seg2_matches if s["class"] == cls), None)
                    if s1 and s2:
                        available_splits.append(f"{cls} ({s1['vacancy_count']} + {s2['vacancy_count']})")
                        
                if available_splits:
                    vacancy_status = "AVAILABLE"
                    vacancy_details = ", ".join(available_splits)
                else:
                    vacancy_status = "WL/REGRET"
                    vacancy_details = "No matching vacant seats found for split."

        if idx < b_idx:
            options.append({
                "train_number": train_no,
                "train_name": train_name,
                "classes": classes,
                "vacancy_status": vacancy_status,
                "vacancy_details": vacancy_details,
                "type": "BACKWARD_EXTENSION",
                "segment_1": {
                    "from": code,
                    "to": destination,
                    "boarding": boarding,
                    "departure_time": boarding_station["departureTime"],
                    "arrival_time": destination_station["arrivalTime"]
                },
                "segment_2": None,
                "break_station": None,
                "break_duration": 0
            })
        elif b_idx < idx < d_idx:
            st = route[idx]
            halt_min = calculate_halt_minutes(st["arrivalTime"], st["departureTime"])
            options.append({
                "train_number": train_no,
                "train_name": train_name,
                "classes": classes,
                "vacancy_status": vacancy_status,
                "vacancy_details": vacancy_details,
                "type": "FORWARD_SPLIT",
                "segment_1": {
                    "from": boarding,
                    "to": code,
                    "departure_time": boarding_station["departureTime"],
                    "arrival_time": st["arrivalTime"]
                },
                "segment_2": {
                    "from": code,
                    "to": destination,
                    "departure_time": st["departureTime"],
                    "arrival_time": destination_station["arrivalTime"]
                },
                "break_station": code,
                "break_duration": int(halt_min)
            })
            
    return options

if __name__ == "__main__":
    # Defaults based on workspace/approved plan context
    boarding = "CBE"
    destination = "MAS"
    date = "2026-08-23"
    
    # Check if inputs provided via CLI
    if len(sys.argv) >= 4:
        boarding = sys.argv[1]
        destination = sys.argv[2]
        date = sys.argv[3]
        
    trains = TrainDiscoveryAgent.fetch_trains(boarding, destination)
    if not trains:
        print(f"No trains found between {boarding} and {destination}.")
        sys.exit(1)
        
    pipeline = AgentPipeline(trains, boarding, destination, date)
    asyncio.run(pipeline.run())
