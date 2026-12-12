-- Raw round reports, kept for a limited time (RAW_ROUNDS_RETENTION_DAYS, default 14) for audits,
-- re-aggregation and future stats such as weapons and kill feeds. At 10k busy servers this is
-- several GB a day, so it is partitioned by UTC day: retention drops whole tables, no VACUUM debt.
-- Long-term archives belong in object storage, not here.
-- Duplicate protection lives in round_keys (a partitioned table cannot have a unique key
-- that leaves out the partition column).
CREATE TABLE "round_reports" (
	"server_id" text NOT NULL,
	"session_id" text NOT NULL,
	"seq" integer NOT NULL,
	"ended_at" timestamptz NOT NULL,
	"received_at" timestamptz NOT NULL DEFAULT now(),
	"payload" jsonb NOT NULL
) PARTITION BY RANGE ("received_at");
--> statement-breakpoint
CREATE INDEX "round_reports_server" ON "round_reports" ("server_id", "received_at");
--> statement-breakpoint
-- Catches rows if partition upkeep ever falls more than three days behind. Should stay empty.
CREATE TABLE "round_reports_default" PARTITION OF "round_reports" DEFAULT;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION ensure_round_partition(for_day date) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
	part text := 'round_reports_' || to_char(for_day, 'YYYYMMDD');
BEGIN
	IF to_regclass(part) IS NULL THEN
		EXECUTE format(
			'CREATE TABLE %I PARTITION OF round_reports FOR VALUES FROM (%L) TO (%L)',
			part, for_day::text || ' 00:00:00+00', (for_day + 1)::text || ' 00:00:00+00'
		);
	END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION drop_round_partitions_before(cutoff date) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
	part text;
	dropped integer := 0;
BEGIN
	FOR part IN
		SELECT c.relname FROM pg_inherits i
		JOIN pg_class c ON c.oid = i.inhrelid
		WHERE i.inhparent = 'round_reports'::regclass AND c.relname ~ '^round_reports_[0-9]{8}$'
	LOOP
		IF to_date(right(part, 8), 'YYYYMMDD') < cutoff THEN
			EXECUTE format('DROP TABLE %I', part);
			dropped := dropped + 1;
		END IF;
	END LOOP;
	RETURN dropped;
END $$;
--> statement-breakpoint
SELECT ensure_round_partition(d::date)
FROM generate_series((now() AT TIME ZONE 'UTC')::date, (now() AT TIME ZONE 'UTC')::date + 3, interval '1 day') AS d;
