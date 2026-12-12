// POST /api/rip {code, hostKey} -> {order}: the host rips a Final Shot pack; the last movie in order wins.
import { makeRip } from "../../lib/core/votes.js";

export const onRequestPost = makeRip();
