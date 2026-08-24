# RailRoutix: Same-Train Multi-Segment Transit Optimizer

This project is an autonomous railway seat-availability analysis and same-train connection planning system. It queries the IRCTC Online Charts website (`https://www.irctc.co.in/online-charts/`) for a supplied list of Indian Railways trains, extracts available AC and non-AC compartments/seats for the train's route, and determines whether a passenger can practically combine two different available seat/class segments on the same train journey, or book a direct segment if it's open.

The core objective is to solve this practical question:
> *"For these trains, can I obtain a useful journey by booking a direct ticket or combining seat availability on different portions of the SAME train, while keeping the transition between the two portions short enough—preferably under 1.5 hours (90 minutes)?"*

---

## Multi-Agent Architecture

The system executes the workflow sequentially using 10 specialized agents implemented inside `planner.py`:

1. **Input Validation Agent**: Validates train numbers, boarding/destination station codes, and the journey date (in `YYYY-MM-DD` format).
2. **Train Route Agent**: Resolves each train number, fetches its route (station sequence and arrival/departure times) from IRCTC, and verifies that the boarding and destination stations exist on the train's path in the correct order.
3. **IRCTC Chart Navigation Agent**: Automatically sets up a headful Playwright browser context, navigates to the IRCTC online charts portal, and initializes the session cookies (bypassing Akamai WAF) by running a mock search and opening the schedule modal. Uses a **fallback search strategy** (querying the user boarding station first, and falling back to the train source station) to handle prepared charts robustly.
4. **Availability Extraction Agent**: Calls the internal IRCTC API (`api/trainComposition` and `api/vacantBerth`) directly from the browser's console context, downloading raw vacancy data for all classes/coaches, and intersecting them with the user's requested journey segment.
5. **Same-Train Combination Agent**: Pairs available segments that belong to the same train, occur in the correct direction (forward sequence), and do not overlap. Also extracts **DIRECT** booking options spanning the entire origin-to-terminal journey.
6. **Combination Scoring Agent**: Evaluates combinations based on time gaps and intermediate station count:
   - **DIRECT** (Score: 110): Direct ticket available for the entire journey without coach shifts.
   - **EXCELLENT** (Score: 100): Gap $\le 30$ mins, $\le 1$ intermediate stations.
   - **GOOD** (Score: 90): Gap $30 - 60$ mins.
   - **ACCEPTABLE** (Score: 70): Gap $60 - 90$ mins.
   - **NOT_RECOMMENDED**: Gap $> 90$ mins or large station gap.
7. **Booking Strategy Agent**: Filters out impractical connections and formats booking advice.
8. **Verification Agent**: Re-checks and verifies routes, index sequences, seat counts, and classifications. Handles direct segment exceptions gracefully.
9. **Final Ranking Agent**: Globally ranks combinations across all trains by highest score, shortest gap duration, highest vacancy counts, and lowest station count.
10. **Final Report Agent**: Displays the connection summary table and detailed train recommendations in markdown format.

---

## Installation & Setup

### Prerequisites
- Python 3.10 or higher (Tested on Python 3.14)
- macOS/Linux/Windows with a local display context (Playwright runs in headful mode to satisfy Akamai bot protection)

### 1. Set Up Environment
Create a virtual environment and activate it:
```bash
# Create venv
python3 -m venv venv

# Activate venv (macOS/Linux)
source venv/bin/activate

# Activate venv (Windows PowerShell)
.\venv\Scripts\Activate.ps1
```

### 2. Install Dependencies
Install the required packages from the public PyPI index:
```bash
pip install --index-url https://pypi.org/simple/ -r requirements.txt
```

### 3. Install Playwright Browsers
Download the Chromium binary needed for automation:
```bash
playwright install chromium
```

---

## How to Run

### Option A: Running via Web UI (Recommended)
1. **Start the FastAPI Backend**:
   Ensure you are in the project folder and the virtual environment is active:
   ```bash
   python app.py
   ```
   *The backend will run on [http://127.0.0.1:8000](http://127.0.0.1:8000).*

2. **Start the React Frontend**:
   Open a new terminal window, navigate to the `frontend` folder, and start Vite:
   ```bash
   cd frontend
   npm run dev
   ```
   *The frontend dashboard will run on [http://localhost:5173/](http://localhost:5173/).*

3. Open **[http://localhost:5173/](http://localhost:5173/)** in your web browser, enter your station codes and date, and click **Plan Seat Connections**. You will see the agent pipeline execute in real-time on the console dashboard!

### Option B: Running via CLI
Run the planner directly by specifying your boarding station, destination, and date as arguments:
```bash
python planner.py [BoardingCode] [DestinationCode] [JourneyDate]
```
Example:
```bash
python planner.py CBE MAS 2026-08-23
```
*(Note: If no arguments are supplied, the script defaults to querying CBE to MAS for today's date).*

---

## Data Model Reference

### Internal Train State
```json
{
  "train_number": "22640",
  "train_name": "CHENNAI SF EXP",
  "route": [
    { "station_code": "ALLP", "station_name": "ALLEPPEY", "arrivalTime": "--", "departureTime": "15:20", "dayCount": 1 }
  ],
  "availability": [],
  "combinations": [],
  "best_combination": null
}
```

### Combination Object
```json
{
  "train_number": "22640",
  "segment_1": {
    "class": "SL",
    "coach": "S5",
    "from": "CBE",
    "to": "TUP",
    "vacancy": 11
  },
  "segment_2": {
    "class": "3A",
    "coach": "B3",
    "from": "TUP",
    "to": "ED",
    "vacancy": 1
  },
  "gap_station_from": "TUP",
  "gap_station_to": "TUP",
  "intermediate_station_count": 0,
  "gap_duration_minutes": 2,
  "classification": "EXCELLENT",
  "score": 100,
  "confidence": "HIGH"
}
```

---

## Free Hosting Strategies

For a full-stack project combining a **FastAPI backend** (running Playwright Chromium) and a **React frontend**, here are the best free hosting options:

1. **Hugging Face Spaces (Docker Space) [RECOMMENDED]**
   - **Cost**: 100% Free (including CPU instance, 16GB RAM, 50GB storage).
   - **How it works**: Write a simple `Dockerfile` installing Playwright system dependencies (`playwright install-deps`) and python packages. Hugging Face automatically spins it up and exposes a public HTTPS endpoint.
   
2. **Koyeb / Render**
   - **Cost**: Free tier available (instance sleeps after inactivity).
   - **How it works**: Deploys from your GitHub repository directly. You can use their Python/Docker builder to configure and run the FastAPI server, serving the static frontend assets compiled in the same project.

3. **Railway.app**
   - **Cost**: Free $5 credit monthly for developer trial.
   - **How it works**: Seamless automatic deployments from GitHub with pre-configured Playwright Nixpacks configurations, running both dev services and production containers easily.

---

## CI/CD Pipeline

The project is integrated with **GitHub Actions** located at `.github/workflows/ci.yml`. On every `push` or `pull_request` to the main branches:
1. It initializes an Ubuntu environment, checks out the codebase, and sets up Python and Node.js.
2. Installs python packages (`requirements.txt`) and node dependencies (`npm ci` using `package-lock.json`).
3. Validates node compilation by building the production bundle (`npm run build`).
