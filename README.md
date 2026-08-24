# 🚂 RailRoutix

Welcome to **RailRoutix** — your personal, smart train journey planner!

Have you ever tried to book a train ticket, only to find out that there are no seats available for your entire journey? RailRoutix solves this problem by acting like a highly intelligent travel agent.

## ✨ What Does It Do?

When you search for a train from your boarding station (e.g., Coimbatore) to your destination (e.g., Chennai), RailRoutix goes beyond a standard ticket search. It searches the **entire route** of the train to find hidden seat availability. 

If a single direct ticket isn't available, RailRoutix intelligently breaks your journey down. It might suggest:
> *"Book one ticket from Coimbatore to Erode in Coach S4, and a second ticket on the **exact same train** from Erode to Chennai in Coach B3."*

You get a confirmed journey on the same train without ever stepping foot outside the station!

## 🚀 Key Features

- **Smart Seat Combinations:** Automatically finds the safest and most convenient coach-switching combinations.
- **Safe Layovers:** Ensures that any seat-switch you make has a comfortable time gap (always less than 90 minutes).
- **Direct Journey Checks:** Always prioritizes direct, single-ticket journeys if they magically become available.
- **Premium User Experience:** A sleek, beautiful dashboard with light/dark modes that is incredibly easy to use.

## 🛠️ How to Use RailRoutix

Using RailRoutix is incredibly simple:

1. **Enter your Boarding Station** (e.g., `CBE` for Coimbatore).
2. **Enter your Destination Station** (e.g., `MAS` for Chennai).
3. **Select your Travel Date**.
4. **Choose a Class** (like 3A, Sleeper, etc.) or leave it blank to search all classes.
5. Click **"Find Seats & Connections"**.

Our automated systems will instantly start hunting for the best possible ticket combinations across all available trains. Once finished, you will see a beautifully ranked list of your best options. 

Click on any recommended option to see a detailed, step-by-step visual timeline of your journey, showing exactly where and when to switch your seats!

---

*Note for Developers: If you are looking to install, run, or modify the code for RailRoutix, please check out the technical documentation located in the [`/backend`](./backend/README.md) and [`/frontend`](./frontend/README.md) folders!*
