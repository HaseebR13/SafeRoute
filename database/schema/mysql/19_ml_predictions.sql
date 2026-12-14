-- ==================================================
-- SafeRoute Database
-- File: 19_ml_predictions.sql
-- Purpose: Traffic models, trained versions, evaluation
--          metrics and speed predictions
-- Dependencies: 04_road_network.sql
-- ==================================================

USE SafeRouteDB;

-- model_code matches the values of the 'model' setting.
CREATE TABLE IF NOT EXISTS ml_models (
    model_code   VARCHAR(16)  NOT NULL,
    model_name   VARCHAR(60)  NOT NULL,
    algorithm    VARCHAR(60)  NOT NULL,
    description  VARCHAR(200) NOT NULL,
    CONSTRAINT pk_ml_models PRIMARY KEY (model_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Traffic speed models the dispatcher can choose';

INSERT IGNORE INTO ml_models (model_code, model_name, algorithm, description) VALUES
    ('static',   'Static speeds',   'None',                'Uses each road''s speed limit'),
    ('baseline', 'Historical mean', 'Mean by speed class', 'Average observed speed for the road class'),
    ('forest',   'Random Forest',   'Random forest regressor', 'Predicts speed from time slot and road class');

CREATE TABLE IF NOT EXISTS ml_model_versions (
    model_version_id       INT          NOT NULL AUTO_INCREMENT,
    model_code             VARCHAR(16)  NOT NULL,
    version_label          VARCHAR(40)  NOT NULL,
    engine                 VARCHAR(40)  NOT NULL,
    data_source            VARCHAR(12)  NOT NULL,
    training_window_start  DATETIME(3)  NULL,
    training_window_end    DATETIME(3)  NULL,
    test_split_at          DATETIME(3)  NULL,
    training_rows          INT          NULL,
    test_rows              INT          NULL,
    artifact_file          VARCHAR(120) NOT NULL,
    registered_at          DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_ml_model_versions PRIMARY KEY (model_version_id),
    CONSTRAINT uq_ml_model_versions_label UNIQUE (model_code, version_label),
    CONSTRAINT fk_ml_model_versions_model FOREIGN KEY (model_code) REFERENCES ml_models (model_code),
    CONSTRAINT ck_ml_model_versions_source CHECK (data_source IN ('observed', 'simulated')),
    CONSTRAINT ck_ml_model_versions_rows CHECK ((training_rows IS NULL OR training_rows >= 0) AND (test_rows IS NULL OR test_rows >= 0)),
    CONSTRAINT ck_ml_model_versions_window CHECK (training_window_end IS NULL OR training_window_end >= training_window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Trained versions of each model';

-- MAE and RMSE are in km/h; R2 has no unit.
CREATE TABLE IF NOT EXISTS ml_model_evaluations (
    evaluation_id     INT            NOT NULL AUTO_INCREMENT,
    model_version_id  INT            NOT NULL,
    dataset           VARCHAR(12)    NOT NULL DEFAULT 'test',
    metric_code       VARCHAR(8)     NOT NULL,
    metric_value      DECIMAL(10, 4) NOT NULL,
    evaluated_at      DATETIME(3)    NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_ml_model_evaluations PRIMARY KEY (evaluation_id),
    CONSTRAINT uq_ml_model_evaluations_metric UNIQUE (model_version_id, dataset, metric_code),
    CONSTRAINT fk_ml_model_evaluations_version FOREIGN KEY (model_version_id) REFERENCES ml_model_versions (model_version_id),
    CONSTRAINT ck_ml_model_evaluations_dataset CHECK (dataset IN ('train', 'validation', 'test')),
    CONSTRAINT ck_ml_model_evaluations_metric CHECK (metric_code IN ('MAE', 'RMSE', 'R2'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Evaluation metrics per model version';

-- A predicted speed for one segment and 5-minute slot. actual_speed_kph
-- is filled when a measurement for that slot becomes available.
CREATE TABLE IF NOT EXISTS traffic_predictions (
    prediction_id            BIGINT        NOT NULL AUTO_INCREMENT,
    model_version_id         INT           NOT NULL,
    origin_location_id       VARCHAR(48)   NOT NULL,
    destination_location_id  VARCHAR(48)   NOT NULL,
    predicted_for            DATETIME(3)   NOT NULL,
    predicted_speed_kph      DECIMAL(6, 2) NOT NULL,
    actual_speed_kph         DECIMAL(6, 2) NULL,
    absolute_error_kph       DECIMAL(6, 2) GENERATED ALWAYS AS (ABS(predicted_speed_kph - actual_speed_kph)) STORED,
    created_at               DATETIME(3)   NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_traffic_predictions PRIMARY KEY (prediction_id),
    CONSTRAINT uq_traffic_predictions_slot UNIQUE (model_version_id, origin_location_id, destination_location_id, predicted_for),
    CONSTRAINT fk_traffic_predictions_version FOREIGN KEY (model_version_id) REFERENCES ml_model_versions (model_version_id),
    CONSTRAINT fk_traffic_predictions_segment FOREIGN KEY (origin_location_id, destination_location_id)
        REFERENCES road_segments (origin_location_id, destination_location_id),
    CONSTRAINT ck_traffic_predictions_speed CHECK (predicted_speed_kph > 0 AND (actual_speed_kph IS NULL OR actual_speed_kph > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Predicted segment speeds and their error';
