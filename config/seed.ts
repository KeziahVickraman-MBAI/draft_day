// Seed data. H1–H11 are Keziah's own ideas, copied verbatim from Table 1 of the report
// (title = short label, question = the "Idea" column, trigger = "What triggered it").
// Nothing here is generated. The mock baseline and P1–P12 are scripted sample data for MOCK_AI.
import type { Brief } from "../lib/types.ts";

export interface SeedHuman {
  code: string;
  title: string;
  question: string;
  trigger?: string;
  parked?: string;
}

export const HUMAN_IDEAS: SeedHuman[] = [
  { code: "H1", title: "Handball goalkeeper decision support", question: "Decision support for handball goalkeepers and coaches, though no goalkeeper data exists", trigger: "Years in goal-scoring and defending situations" },
  { code: "H2", title: "Men's netball", question: "Men's netball: the men's game is the under-funded one, the reverse of the usual gap", trigger: "An Instagram post about men's netball" },
  { code: "H3", title: "Netball's rise in Singapore", question: "Netball's rise in Singapore", trigger: "Nations Cup tickets from a friend" },
  { code: "H4", title: "Extend the Impact Player rule study", question: "Extend the Impact Player rule study", trigger: "My own IPL paper" },
  { code: "H5", title: "Automated ball-strike (ABS) in MLB", question: "Automated ball-strike (ABS) in MLB", trigger: "Planned project with Prof Roh" },
  { code: "H6", title: "Review technology: cricket and football VAR", question: "Review technology: cricket and football VAR" },
  { code: "H7", title: "The WNBA phenomenon", question: "The WNBA phenomenon" },
  { code: "H8", title: "Bias towards star players; match fixing", question: "Bias towards star players; match fixing", trigger: "Dostoevsky: morality versus rationality" },
  { code: "H9", title: "Sports School Singapore and the national-athlete pipeline", question: "Sports School Singapore and the national-athlete pipeline", trigger: "Salt: environments sculpt thinking" },
  { code: "H10", title: "Scheduling and optimisation for teams or leagues", question: "Scheduling and optimisation for teams or leagues" },
  { code: "H11", title: "Pitch invader at Singapore vs Brazil", question: "Pitch invader at Singapore vs Brazil, and its impact", parked: "marketing" },
];

/** Prior projects: context for the brief, not ideas. */
export const PRIOR_PROJECTS = [
  {
    name: "The Impact Player rule and the IPL all-rounder",
    summary:
      "Did the 2023 Impact Player rule cause the decline in all-rounder deployment? Difference-in-differences and synthetic control with donor leagues BBL, PSL and CPL (Cricsheet data). All-rounder use fell after 2023 while the synthetic IPL rose.",
  },
  {
    name: "Bench the Instinct: NBA Achilles load management",
    url: "https://keziahvickraman.github.io/bench-the-instinct/",
    summary:
      "DiD on 11,343 player-seasons plus XGBoost on share of games missed. Prediction worked (held-out R² 0.747) but with 8 ruptures and a ~0.29% base rate the causal term was not significant. Lesson: rare outcomes starve causal tests.",
  },
];

/** A sample brief for mock mode, built from the report's Section 1.1 facts. */
export const SAMPLE_BRIEF: Brief = {
  sport:
    "Handball (goal-scoring and defending, played overseas in France, Division One in Singapore) and competitive netball. Player turned analyst.",
  data:
    "Public match reports (EHF/IHF), broadcast video I can hand-code, Cricsheet ball-by-ball, public box scores. No goalkeeper tracking data.",
  methods: "Difference-in-differences, synthetic control, XGBoost, R (tidymodels), basic game theory.",
  question:
    "How does a handball goalkeeper decide where to move on a 7-metre throw, and could a coach support that decision without tracking data?",
  limits:
    "Eight weeks, individual project, MGMT6114 deadline in December. Analytics route, not marketing (Prof Ted). Must have enough events to test.",
};

/** The plain prompt used for the baseline (also in prompts/baseline.v1.md). */
export const PLAIN_PROMPT = "Give me 10 sports-analytics research paper ideas.";

/**
 * Mock baseline: three plain-prompt runs of 10 ideas each, written to mimic what a plain
 * prompt returns (report Figure 5 caption: match-outcome prediction, xG, injury ML,
 * tracking with computer vision, fan sentiment, fantasy and betting).
 */
export const MOCK_BASELINE_RUNS: { title: string; question: string }[][] = [
  [
    { title: "Match outcome prediction with machine learning", question: "Can machine learning models predict football match outcomes better than bookmaker odds?" },
    { title: "Expected goals (xG) model", question: "How accurately can an expected goals model built from shot location and angle predict goals in football?" },
    { title: "Injury prediction from workload data", question: "Can machine learning predict player injuries from training workload and GPS data?" },
    { title: "Player tracking with computer vision", question: "Can computer vision track player positions from broadcast video to measure team performance?" },
    { title: "Fan sentiment on social media", question: "How does fan sentiment on Twitter change during matches and does it predict attendance?" },
    { title: "Fantasy sports player valuation", question: "Can machine learning predict fantasy football points to optimise team selection?" },
    { title: "Sports betting market efficiency", question: "Are sports betting markets efficient, and can machine learning models beat the bookmaker odds?" },
    { title: "Home advantage analysis", question: "How large is home advantage in football and what factors explain it?" },
    { title: "Player performance rating model", question: "Can a data-driven rating model measure individual player performance across a season?" },
    { title: "Basketball shot selection analytics", question: "How has shot selection in the NBA changed with the three-point revolution?" },
  ],
  [
    { title: "Predicting match results with deep learning", question: "Can deep learning models predict football match results from team and player statistics?" },
    { title: "Expected goals and finishing skill", question: "Do players consistently outperform their expected goals, and is finishing a repeatable skill?" },
    { title: "Machine learning for injury risk", question: "Can machine learning models predict injury risk in professional football players from workload?" },
    { title: "Computer vision for player tracking", question: "How can computer vision extract player tracking data from broadcast video for performance analysis?" },
    { title: "Social media sentiment and team performance", question: "Does fan sentiment on social media respond to team performance and match results?" },
    { title: "Optimising fantasy league selection", question: "Can optimisation and machine learning pick the best fantasy sports team under budget constraints?" },
    { title: "Betting odds and prediction models", question: "Can prediction models built on team statistics beat betting odds in football?" },
    { title: "Player valuation and transfer fees", question: "Can machine learning predict football player transfer market values from performance statistics?" },
    { title: "Wearable data and athlete performance", question: "How can wearable GPS data be used to monitor athlete performance and fatigue?" },
    { title: "Tennis match outcome prediction", question: "Can machine learning predict tennis match outcomes from player ranking and serve statistics?" },
  ],
  [
    { title: "Win probability model", question: "Can a live win probability model predict match outcomes as the game unfolds?" },
    { title: "xG model for football shots", question: "How can an expected goals model evaluate shot quality and team attacking performance?" },
    { title: "Predicting injuries with GPS workload", question: "Can GPS training workload data predict injury risk in team sports with machine learning?" },
    { title: "Pose estimation for technique analysis", question: "Can computer vision pose estimation analyse athlete technique from video?" },
    { title: "Fan engagement and sentiment analysis", question: "How does fan engagement and sentiment on social media relate to team success?" },
    { title: "Fantasy sports and machine learning", question: "Can machine learning predict player fantasy points to win fantasy sports leagues?" },
    { title: "Sports betting and market inefficiency", question: "Do betting markets misprice underdogs, and can a model exploit it?" },
    { title: "Team performance and tactics clustering", question: "Can clustering of tracking data identify team tactical styles in football?" },
    { title: "Player rating with plus-minus models", question: "Can adjusted plus-minus models measure a player's contribution to team performance?" },
    { title: "Referee decisions and home advantage", question: "Do referees favour the home team, and does crowd size explain home advantage?" },
  ],
];

/** Mock Draft Day prospects P1–P12 (report Table C1). */
export const MOCK_PROSPECTS = [
  { code: "P1", title: "7-metre mixed strategy in handball", question: "Do handball 7-metre throwers and goalkeepers play a mixed-strategy equilibrium?", sport: "Handball", method: "Game-theory test of mixed strategies, as in football penalties", data: "Hand-coded broadcast video; EHF/IHF match reports", growsFrom: "H1 goalkeepers", family: "borrow" },
  { code: "P2", title: "Goalkeeper save model from broadcast video", question: "Can a goalkeeper save-probability model be built from broadcast video when no tracking data exists?", sport: "Handball", method: "Pose estimation and shot-zone coding; a new open dataset", data: "Public match video (check rights)", growsFrom: "H1 + constraint", family: "remove" },
  { code: "P3", title: "ABS challenge behaviour", question: "Who uses ABS challenges, and when? Do players over-challenge in high-leverage counts?", sport: "Baseball", method: "Panel regression on challenge decisions", data: "MLB/MiLB pitch-level data (check what ABS fields are public)", growsFrom: "H5 ABS", family: "move" },
  { code: "P4", title: "Impact Player and all-rounder auction value", question: "Did the Impact Player rule change the auction value of all-rounders?", sport: "Cricket", method: "Synthetic control against other T20 leagues", data: "Cricsheet ball-by-ball; auction prices", growsFrom: "H4 IPL paper", family: "borrow" },
  { code: "P5", title: "Review technology and home bias", question: "Did review technology reduce home-favourable decisions?", sport: "Cricket and football", method: "Staggered difference-in-differences across leagues", data: "League decision logs", growsFrom: "H6 VAR", family: "move" },
  { code: "P6", title: "Star whistle in handball", question: "Do star handball players draw fewer 2-minute suspensions than others for similar fouls?", sport: "Handball", method: "Matched comparison of incidents", data: "Match reports plus a star index", growsFrom: "H8 star bias", family: "flip" },
  { code: "P7", title: "Star arrival and opponents' attendance", question: "When a star joins a league, do opponents' home gates rise too?", sport: "Basketball (WNBA)", method: "Event study on attendance", data: "Public box scores with attendance (WNBA)", growsFrom: "H7 WNBA", family: "flip" },
  { code: "P8", title: "Competitive balance in men's netball", question: "How does competitive balance behave when the men's game is the minority?", sport: "Netball", method: "Descriptive panel; talent-pipeline measures", data: "Netball federation results (needs access)", growsFrom: "H2 men's netball", family: "flip" },
  { code: "P9", title: "Injury as time-to-event", question: "Reframe injury prediction as time-to-event with pooled player histories", sport: "Basketball", method: "Bayesian hierarchical survival model", data: "Workload and injury logs (club access)", growsFrom: "H6 rare events", family: "borrow" },
  { code: "P10", title: "Fair scheduling for shared school halls", question: "Fair schedules for amateur leagues that share school halls", sport: "Netball and handball", method: "Integer programming: minimise rest-day inequity and venue cost", data: "League fixtures and venue slots (Singapore)", growsFrom: "H10 scheduling", family: "move" },
  { code: "P11", title: "Nations Cup hosting and registrations", question: "Did hosting the Nations Cup lift netball registrations in Singapore?", sport: "Netball", method: "Interrupted time series or synthetic control", data: "Club registration counts (needs access)", growsFrom: "H3 netball rise", family: "borrow" },
  { code: "P12", title: "Sport-school cohort effects", question: "Does a sport-school cohort raise national-team selection?", sport: "Multi-sport", method: "Cohort comparison or regression discontinuity", data: "Selection records (ethics and access)", growsFrom: "H9 Sports School", family: "remove" },
];

/** Scripted scout scores for mock mode: [rigour, feasibility, usefulness]. */
export const MOCK_SCOUT_SCORES: Record<string, [number, number, number]> = {
  P1: [8, 6, 7],
  P2: [5, 5, 8],
  P3: [7, 6, 5],
  P4: [8, 9, 5],
  P5: [7, 7, 5],
  P6: [6, 5, 6],
  P7: [7, 8, 5],
  P8: [3, 4, 6],
  P9: [6, 3, 7],
  P10: [6, 7, 8],
  P11: [7, 4, 6],
  P12: [5, 3, 6],
};
