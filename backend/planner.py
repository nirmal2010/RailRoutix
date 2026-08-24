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
        import os
        headless_mode = os.getenv("PLAYWRIGHT_HEADLESS", "true").lower() == "true"
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                headless=headless_mode,
                args=["--disable-http2", "--disable-blink-features=AutomationControlled"]
            )
            context = await browser.new_context(
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
                viewport={"width": 1280, "height": 720}
            )
            page = await context.new_page()
            
            # Navigate to the origin to avoid CORS errors when calling fetch in evaluate()
            print(f"Navigating to origin {IRCTCUrl.CHARTS_PORTAL.value} ...")
            navigation_success = False
            for attempt in range(1, 3):
                try:
                    print(f"Navigation attempt {attempt}...")
                    # Using domcontentloaded is much faster and doesn't get blocked by slow assets
                    await page.goto(IRCTCUrl.CHARTS_PORTAL.value, wait_until="domcontentloaded", timeout=20000)
                    navigation_success = True
                    break
                except Exception as e:
                    print(f"Navigation attempt {attempt} failed: {str(e)}")
                    # Check if the input selector is already visible despite the timeout/error
                    try:
                        await page.wait_for_selector(Selector.TRAIN_INPUT.value, timeout=2000)
                        print("Input selector is visible. Proceeding despite page load warning.")
                        navigation_success = True
                        break
                    except Exception:
                        pass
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
                print(f"Waiting for train input selector: {train_input_selector} ...")
                await page.wait_for_selector(train_input_selector, timeout=15000)
                print("Focusing train input...")
                await page.focus(train_input_selector)
                print(f"Typing train number '{init_train}'...")
                await page.keyboard.type(init_train)
                await page.wait_for_timeout(3000)
                print("Pressing ArrowDown and Enter to select train...")
                await page.keyboard.press("ArrowDown")
                await page.wait_for_timeout(500)
                await page.keyboard.press("Enter")
                await page.wait_for_timeout(3000)
                
                # Focus and type Boarding Station React-Select input
                station_input_selector = Selector.STATION_INPUT.value
                print(f"Waiting for station input selector: {station_input_selector} ...")
                await page.wait_for_selector(station_input_selector, timeout=15000)
                print("Focusing station input...")
                await page.focus(station_input_selector)
                print(f"Typing station '{init_station}'...")
                await page.keyboard.type(init_station)
                await page.wait_for_timeout(3000)
                print("Pressing ArrowDown and Enter to select station...")
                await page.keyboard.press("ArrowDown")
                await page.wait_for_timeout(500)
                await page.keyboard.press("Enter")
                await page.wait_for_timeout(2000)
                
                # Click Get Train Chart button
                button_selector = Selector.GET_CHART_BUTTON.value
                print(f"Clicking Get Train Chart button: {button_selector} ...")
                await page.click(button_selector, force=True)
                print("Waiting 8s for chart data to populate in DOM...")
                await page.wait_for_timeout(8000)
                
                # Click SCHEDULE to activate schedule enquiry cookies/headers
                print("Searching for SCHEDULE button in page buttons...")
                class_buttons = await page.query_selector_all("button")
                for btn in class_buttons:
                    text = (await btn.inner_text()).strip()
                    if Selector.SCHEDULE_TEXT.value in text:
                        print("Clicking SCHEDULE button in UI to activate cookies...")
                        await btn.click(force=True)
                        await page.wait_for_timeout(4000)
                        break
                
                # Press Escape to close schedule popup
                print("Closing schedule popup via Escape key...")
                await page.keyboard.press(Selector.KEY_ESCAPE.value)
                await page.wait_for_timeout(1000)
                
                # Debug active session cookies
                cookies = await context.cookies()
                cookie_names = [c["name"] for c in cookies]
                print(f"Session initialized successfully! Active cookies: {cookie_names}")
                
            except Exception as e:
                print(f"Warning during session initialization: {str(e)}")
                # Debug cookies even if initialization fails
                try:
                    cookies = await context.cookies()
                    cookie_names = [c["name"] for c in cookies]
                    print(f"Current session cookies: {cookie_names}")
                except Exception:
                    pass
                print("Will attempt fetch requests anyway...")
            
            # Helper to execute fetch calls in the browser context
            async def browser_fetch(url, method="GET", payload=None):
                print(f"[browser_fetch] Requesting URL: {url} (Method: {method})")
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
                res = await page.evaluate(js_fetch, {"url": url, "method": method, "payload": payload})
                if "error" in res or not res.get("ok"):
                    print(f"[browser_fetch] Error: {res.get('error')} (Status: {res.get('status')})")
                else:
                    data = res.get("data")
                    keys_summary = list(data.keys()) if isinstance(data, dict) else "non-dict response"
                    print(f"[browser_fetch] Success! Received data summary: {keys_summary}")
                return res

            for train in self.train_numbers:
                print(f"\n==========================================")
                print(f"Processing Train: {train}")
                print(f"==========================================")
                
                # Initialize data model for the train
                self.data_store[train] = {
                    "train_number": train,
                    "train_name": "",
                    "route": [],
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
                
                train_source = route[0]["station_code"]
                print(f"Route verified: {train_name} ({len(route)} stations). Source: {train_source}")
                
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
