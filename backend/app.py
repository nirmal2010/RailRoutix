import sys
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List

# Add current path to import planner
sys.path.append(".")
from planner import AgentPipeline, TrainDiscoveryAgent, extract_alternative_stations, build_alternative_options

app = FastAPI(title="Railway Journey Planner API", version="1.0.0")

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class PlanRequest(BaseModel):
    boarding: str = Field(..., example="CBE")
    destination: str = Field(..., example="MAS")
    date: str = Field(..., example="2026-08-23")
    preferred_class: Optional[str] = Field(None, example="3A")

class AlternativeStationsRequest(BaseModel):
    current_boarding: str = Field(..., example="CBE")
    destination: str = Field(..., example="MAS")
    train_schedule: Optional[Any] = Field(None, example="JSON or string schedule text")
    date: Optional[str] = Field(None, example="2026-08-23")
    preferred_class: Optional[str] = Field(None, example="3A")

from typing import Any

@app.post("/api/alternative-stations")
async def get_alternative_stations(req: AlternativeStationsRequest):
    try:
        if req.train_schedule:
            options = build_alternative_options(req.current_boarding, req.destination, req.train_schedule, "Manual", "Manual Train")
            return {
                "type": "single",
                "options": options
            }
        else:
            if not req.date:
                raise HTTPException(status_code=400, detail="Date is required when train_schedule is not provided.")
            
            trains_map = TrainDiscoveryAgent.fetch_trains_detail(req.current_boarding, req.destination)
            trains = list(trains_map.keys())
            if not trains:
                return {
                    "type": "multiple",
                    "options": []
                }
            
            pipeline = AgentPipeline(
                train_numbers=trains,
                boarding=req.current_boarding,
                destination=req.destination,
                date=req.date,
                preferred_class=req.preferred_class
            )
            await pipeline.run()
            
            all_options = []
            for train, store in pipeline.data_store.items():
                if store["status"] == "SUCCESS" and store["route"]:
                    cls_list = trains_map.get(train, {}).get("classes", None)
                    tr_name = trains_map.get(train, {}).get("train_name", store["train_name"])
                    availability = store.get("availability", [])
                    opts = build_alternative_options(
                        boarding=req.current_boarding,
                        destination=req.destination,
                        route=store["route"],
                        train_no=train,
                        train_name=tr_name,
                        classes=cls_list,
                        availability=availability
                    )
                    all_options.extend(opts)
            return {
                "type": "multiple",
                "options": all_options
            }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/plan")
async def plan_journey(req: PlanRequest):
    # Fetch trains dynamically via TrainDiscoveryAgent
    trains = TrainDiscoveryAgent.fetch_trains(req.boarding, req.destination)
    if not trains:
        raise HTTPException(status_code=404, detail=f"No trains found between {req.boarding} and {req.destination}")
    
    try:
        pipeline = AgentPipeline(
            train_numbers=trains,
            boarding=req.boarding,
            destination=req.destination,
            date=req.date,
            preferred_class=req.preferred_class
        )
        
        # Run the sequential agents pipeline
        await pipeline.run()
        
        # Compile global recommendations and exclusions
        all_recs = []
        exclusions = []
        class_rank = {"DIRECT": 4, "EXCELLENT": 3, "GOOD": 2, "ACCEPTABLE": 1}
        
        for train_no, store in pipeline.data_store.items():
            if store["status"] != "SUCCESS":
                exclusions.append({
                    "train_number": train_no,
                    "train_name": store["train_name"] or "Unknown",
                    "reason": store["status"]
                })
                continue
                
            combs = store["combinations"]
            for c in combs:
                all_recs.append(c)
                
            if not combs:
                exclusions.append({
                    "train_number": train_no,
                    "train_name": store["train_name"],
                    "reason": "NO_PRACTICAL_COMBINATIONS_FOUND"
                })
        
        # Globally rank recommendations
        all_recs.sort(key=lambda x: (
            -class_rank.get(x["classification"], 0),
            x["gap_duration_minutes"],
            -x["score"],
            -(x["segment_1"]["vacancy"] + (x["segment_2"]["vacancy"] if x["segment_2"] is not None else 0)),
            x["intermediate_station_count"]
        ))
        
        return {
            "boarding": pipeline.boarding,
            "destination": pipeline.destination,
            "date": pipeline.date,
            "trains": pipeline.data_store,
            "recommendations": all_recs,
            "exclusions": exclusions
        }
        
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal Server Error: {str(e)}")

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Railway Journey Planner"}

if __name__ == "__main__":
    import uvicorn
    import os
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host=host, port=port, reload=True)
