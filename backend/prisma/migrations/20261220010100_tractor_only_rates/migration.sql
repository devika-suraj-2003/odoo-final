-- Tractor on its own, by the hour, a little below tractor + rotavator.
INSERT INTO "RateCard" ("id", "machineType", "season", "unit", "rate") VALUES
  ('rate_tractor_kharif', 'TRACTOR', 'KHARIF', 'HOUR', 800),
  ('rate_tractor_rabi', 'TRACTOR', 'RABI', 'HOUR', 900)
ON CONFLICT ("machineType", "season") DO NOTHING;
