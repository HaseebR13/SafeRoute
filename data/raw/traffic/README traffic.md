---
license: apache-2.0
---
---
license: apache-2.0
category: transportation
region: pk
task_categories:
- tabular-regression
tags:
- traffic
- lahore
- smart-city
- time-series
size_categories:
- 10K<n<100K [Adjust based on your row count]
---

# Lahore Traffic & Route Dataset

This dataset contains historical traffic flow information across major junctions in **Lahore, Pakistan**. It was collected to train the **LahoreRoutePredictor** model.

## Dataset Summary
- Primary Goal: Predicting travel time and congestion across different day types,times of day and zone type
- Coverage: all major zones of the city including gulberg, model town, shahdarah


## Data Fields

Column Name              Description
origin_zone / dest_zone   The starting and ending points in Lahore
road_typeType of road (   e.g., Highway, Residential, Arterial)
speed_limit_kmh           The official speed limit for that road
num_lanes                 Number of traffic lanes available
is_one_way                Whether the road is a one-way street (True/False)
distance_km               Length of the route in kilometers
road_curvature            Measure of how curvy or straight the road is
has_signal                Presence of a traffic light (True/False)
is_construction           Active roadwork on the route (True/False)
weather_condition         Weather status (e.g., Clear, Rain, Smog)
time_slot                 The specific time window (e.g., Morning Peak, Evening Peak)
day_type                  Categorization of the day (e.g., Working Day, School Holiday)
congestion_multiplier     Target Variable: The factor by which traffic increases travel time.

## How to use with 🤗 Datasets
You can load this dataset directly using the `datasets` library:

```python
from datasets import load_dataset

dataset = load_dataset("HaajraMumtaz/LahoreTrafficData")
print(dataset['train'][0])
```

## Data Collection
The data was gathered via OpenStreetMap, Google Maps API and kaggle dataset for lahore traffic

## Limitations
- difficult to gather real noise
## Citation
```text
Mumtaz, H. (2024). Lahore Traffic & Route Dataset. Hugging Face.
```
