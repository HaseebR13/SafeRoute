# Traffic data and model evaluation

The supplied CSV covers six simulated directed road segments at half-hour intervals over 14 days. Speed is the supervised target. The graph converts predicted km/h to minutes using 60 × distance in km / speed in km/h.

| CSV field | Meaning and units |
| --- | --- |
| segment | Directed road identifier, such as depot/junction |
| sample | Zero-based half-hour index within the series |
| timestamp | ISO 8601 timestamp with UTC offset. The generator uses Pakistan time. |
| vehicle_count | Simulated vehicle count for the observation |
| speed | Observed speed in km/h |
| source | Provenance label, simulated in the bundled sample |

The predictors are cyclical time of day, weekend indicator and road speed class. The generator uses vehicle count to produce speeds. The runtime prediction needs only time and road class. The first 11 days supply 3,168 training rows. The final three days supply 864 holdout rows. The split is 23 January 2026 at 00:00 PKT.

| Model | Holdout MAE (km/h) | RMSE (km/h) | R² |
| --- | ---: | ---: | ---: |
| Training mean per speed class | 3.157 | 3.974 | 0.8026 |
| Bundled regression forest | 1.500 | 1.901 | 0.9548 |

The saved forest table has separate weekday and weekend five-minute slots. C# uses stored road speeds if prediction fails. The saved report and tables are in `ml/traffic_model.json`.

## Teacher-supplied observations

1. Preserve the original CSV and record source, collection period, time zone, road IDs and speed units. Map directions and speed classes to the project's roads.
2. Convert units and timestamps explicitly. Count duplicates, missing speeds, unknown segments and rejected rows. Retain genuine low speeds and document how stopped traffic should be handled.
3. Split by timestamp across all roads before fitting. Fit the baseline and forest using training rows only. Apply identical features and the same time cutoff to both models.
4. Report dataset provenance, train/test ranges and row counts, MAE, RMSE and R² for both predictors. Record an undefined R² if the test target is constant. Label real and simulated evaluations separately.

The bundled training command regenerates its synthetic CSV and model. Use a separate working copy and input reader for an external evaluation.
