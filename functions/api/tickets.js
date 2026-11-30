// GET /api/tickets?show=CODE -> live tally; POST /api/tickets {show, name, movie} -> cast a ballot.
import { ballots } from "../../lib/core/votes.js";

export const { onRequestGet, onRequestPost } = ballots;
