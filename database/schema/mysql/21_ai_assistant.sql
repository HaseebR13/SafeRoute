-- ==================================================
-- SafeRoute Database
-- File: 21_ai_assistant.sql
-- Purpose: Dispatch assistant messages, drafts, proposed
--          actions, their confirmation and user feedback
-- Dependencies: 12_emergency_incidents.sql
-- ==================================================
-- A proposal never acts on its own: a dispatcher must confirm it.
-- A proposal with no decision row is pending until expires_at.
-- username columns are text because practice guests have no account.

USE SafeRouteDB;

CREATE TABLE IF NOT EXISTS assistant_proposals (
    proposal_id  VARCHAR(40) NOT NULL,
    username     VARCHAR(40) NOT NULL,
    action_type  VARCHAR(12) NOT NULL,
    incident_id  VARCHAR(32) NULL,
    payload      JSON        NOT NULL,
    created_at   DATETIME(3) NOT NULL,
    expires_at   DATETIME(3) NOT NULL,
    CONSTRAINT pk_assistant_proposals PRIMARY KEY (proposal_id),
    CONSTRAINT fk_assistant_proposals_incident FOREIGN KEY (incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT ck_assistant_proposals_action CHECK (action_type IN ('register', 'assign')),
    CONSTRAINT ck_assistant_proposals_target CHECK (action_type = 'register' OR incident_id IS NOT NULL),
    CONSTRAINT ck_assistant_proposals_expiry CHECK (expires_at > created_at),
    CONSTRAINT ck_assistant_proposals_json CHECK (JSON_VALID(payload))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Actions suggested by the assistant';

CREATE TABLE IF NOT EXISTS assistant_proposal_decisions (
    proposal_id          VARCHAR(40) NOT NULL,
    decision             VARCHAR(10) NOT NULL,
    decided_at           DATETIME(3) NOT NULL,
    decided_by           VARCHAR(40) NOT NULL,
    result_incident_id   VARCHAR(32) NULL,
    CONSTRAINT pk_assistant_proposal_decisions PRIMARY KEY (proposal_id),
    CONSTRAINT fk_assistant_proposal_decisions_proposal FOREIGN KEY (proposal_id) REFERENCES assistant_proposals (proposal_id),
    CONSTRAINT fk_assistant_proposal_decisions_incident FOREIGN KEY (result_incident_id) REFERENCES incidents (incident_id),
    CONSTRAINT ck_assistant_proposal_decisions_value CHECK (decision IN ('Confirmed', 'Cancelled')),
    CONSTRAINT ck_assistant_proposal_decisions_result CHECK (
        (decision = 'Confirmed' AND result_incident_id IS NOT NULL) OR (decision = 'Cancelled' AND result_incident_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Confirmation or cancellation of each proposal';

CREATE TABLE IF NOT EXISTS chat_messages (
    message_id       VARCHAR(40) NOT NULL,
    username         VARCHAR(40) NOT NULL,
    sender           VARCHAR(12) NOT NULL,
    body             TEXT        NOT NULL,
    message_kind     VARCHAR(16) NOT NULL,
    detected_intent  VARCHAR(40) NULL,
    proposal_id      VARCHAR(40) NULL,
    created_at       DATETIME(3) NOT NULL,
    CONSTRAINT pk_chat_messages PRIMARY KEY (message_id),
    CONSTRAINT fk_chat_messages_proposal FOREIGN KEY (proposal_id) REFERENCES assistant_proposals (proposal_id),
    CONSTRAINT ck_chat_messages_sender CHECK (sender IN ('user', 'assistant')),
    CONSTRAINT ck_chat_messages_kind CHECK (message_kind IN
        ('question', 'answer', 'clarification', 'proposal', 'help', 'completed', 'cancelled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Assistant conversation history';

-- The incident draft the assistant is still collecting, per user.
CREATE TABLE IF NOT EXISTS chat_contexts (
    username    VARCHAR(40) NOT NULL,
    draft       JSON        NOT NULL,
    updated_at  DATETIME(3) NOT NULL,
    CONSTRAINT pk_chat_contexts PRIMARY KEY (username),
    CONSTRAINT ck_chat_contexts_json CHECK (JSON_VALID(draft))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Conversation context (incident draft) per user';

CREATE TABLE IF NOT EXISTS assistant_feedback (
    feedback_id  BIGINT       NOT NULL AUTO_INCREMENT,
    message_id   VARCHAR(40)  NOT NULL,
    username     VARCHAR(40)  NOT NULL,
    rating       TINYINT      NOT NULL,
    comment      VARCHAR(300) NULL,
    created_at   DATETIME(3)  NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT pk_assistant_feedback PRIMARY KEY (feedback_id),
    CONSTRAINT uq_assistant_feedback_message UNIQUE (message_id, username),
    CONSTRAINT fk_assistant_feedback_message FOREIGN KEY (message_id) REFERENCES chat_messages (message_id),
    CONSTRAINT ck_assistant_feedback_rating CHECK (rating IN (-1, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Thumbs up or down on assistant answers';
