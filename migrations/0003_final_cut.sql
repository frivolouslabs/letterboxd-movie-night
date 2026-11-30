-- Final Cut votes: guests pitch one movie each, the host shuffles them down to 3, then everyone votes.
ALTER TABLE votes ADD COLUMN mode TEXT NOT NULL DEFAULT 'host';   -- 'host' (host picks) | 'everyone' (Final Cut)
ALTER TABLE votes ADD COLUMN phase TEXT NOT NULL DEFAULT 'vote';  -- 'pitch' (collecting picks) | 'vote'
ALTER TABLE votes ADD COLUMN pitched TEXT;                        -- every pitch, kept after the shuffle
