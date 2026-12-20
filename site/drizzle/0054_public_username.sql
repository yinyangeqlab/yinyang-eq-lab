-- Existing challenge aliases remain leaderboard-only until the listener explicitly links a public name.
ALTER TABLE ear_practice_profiles ADD COLUMN public_credit INTEGER NOT NULL DEFAULT 0 CHECK(public_credit IN (0,1));
