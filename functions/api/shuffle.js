// POST /api/shuffle {code, hostKey} -> {movies, pitched}: a Final Cut vote, shuffled down to 3 at random.
import { makeShuffle } from "../../lib/core/votes.js";

export const onRequestPost = makeShuffle({ keep: 3 });
