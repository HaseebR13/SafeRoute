# Data Darbar query result

Extracted 2026-12-07 from the Data Darbar warehouse (build 2026-11-23, catalogue v1).
Rows: 300.

## Query

```sql
SELECT *
FROM healthsites_osm_2019
WHERE district_2023 = 'Lahore'
```

## Table `healthsites_osm_2019`

Health amenities of Pakistan mapped on OpenStreetMap, as exported by healthsites.io in October 2019: 2,638 hospitals, clinics, pharmacies, doctors and dentists.

**Unit:** facilities  
**Source:** © OpenStreetMap contributors, exported by healthsites.io (9 October 2019); Open Database Licence (ODbL) 1.0 - https://healthsites.io, https://www.openstreetmap.org/copyright  
**Rows in warehouse:** 2,638  
**Parquet:** https://hibasameen.github.io/datadarbar/data/warehouse/healthsites_osm_2019.parquet

### Caveats

Volunteer-mapped and uneven: most points were last edited in 2016 to 2018, cities are far better covered than rural districts, and 50 of 156 districts have no clinic, hospital, doctor or dentist in it at all. District totals correlate with Census 2023’s hospital buildings at 0.68, against 0.88 for health_facilities_pk, and 81 per cent of these care points have an ALHASAN facility within 250 metres, so for coverage use health_facilities_pk and treat this as a cross-check. amenity is OSM’s tag. Contact numbers and the editors’ usernames are left out. This table is OpenStreetMap data under the ODbL, not CC BY: a database made from it must credit OpenStreetMap contributors and stay under the ODbL.

### Columns

| column | type | description |
|---|---|---|
| `row_id` | bigint | row number in this release |
| `osm_id` | bigint | OpenStreetMap element id |
| `osm_type` | varchar | node or way |
| `healthsites_uuid` | varchar | healthsites.io identifier |
| `name` | varchar | name as mapped (125 rows have none) |
| `amenity` | varchar | OSM amenity tag: hospital \| clinic \| pharmacy \| doctors \| dentist |
| `healthcare` | varchar | OSM healthcare tag, where set |
| `speciality` | varchar | OSM healthcare:speciality, where set |
| `operator` | varchar | operator, where set |
| `operator_type` | varchar | operator type, where set |
| `beds` | varchar | beds, where set |
| `emergency` | boolean | emergency department, where set |
| `opening_hours` | varchar | opening hours, where set |
| `wheelchair` | boolean | wheelchair access, where set |
| `address` | varchar | address as mapped, where set |
| `completeness_pct` | double | healthsites.io’s own completeness score |
| `last_edited` | date | date the element was last edited on OSM |
| `lat` | double | latitude, WGS84, 6 dp |
| `lng` | double | longitude, WGS84, 6 dp |
| `district_code` | varchar | PBS Census 2023 district code of the polygon the point falls in; joins place_indicators and the census panels |
| `district_2023` | varchar | that district’s name on the PBS 2023 layer |
| `province_2023` | varchar | its province or territory on the PBS 2023 layer |
| `district_key` | varchar | Data Darbar’s 147-district key of the polygon the point falls in; joins district_indicators, mpi_districts, health_access_district |
| `source` | varchar | source and licence |
| `release` | date | the source’s own date |

## Method

Every table is built by a reproducible pipeline from the published source (PBS and Finance Division PDF tables parsed programmatically, survey microdata, and State Bank series fetched from the EasyData API), cleaned into a DuckDB + Parquet warehouse and exported unchanged to these files. Survey-based district figures are sample estimates; trade is customs-basis (PBS) on the trade tables and payments-basis (SBP) on the State Bank tables, and the two will not match. The full methodology — district crosswalks, the multidimensional poverty index, the budget parser, the SBP hierarchies and identity checks — is under **Methodology** at https://hibasameen.github.io/datadarbar/.

## Licence and citation

Data Darbar’s derived data CC BY 4.0 unless a table states other terms (each table’s licence field) · code MIT. The underlying statistics are public publications of the Government of Pakistan and the State Bank of Pakistan.

Suggested citation: Sameen, H. (2026). *Data Darbar: healthsites_osm_2019*. https://hibasameen.github.io/datadarbar/ — derived from © OpenStreetMap contributors, exported by healthsites.io (9 October 2019); Open Database Licence (ODbL) 1.0 - https://healthsites.io, https://www.openstreetmap.org/copyright.
