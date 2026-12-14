// Mock mode: hand-written idea cards, each tagged with the exact cards (by title) it is built from.
// In mock mode a deal picks from this library, so every sample idea reads as a real research question
// and its origin is exactly the cards listed. Several are adapted from the report's sample prospects (Table C1).
// Nothing here is a citation; the "why new" lines make no claim about specific papers.

export interface ScriptedIdea {
  key: string;
  cards: { question: string; setting: string; method: string; wildcard: string | null };
  title: string;
  question: string;
  whyNew: string;
}

const S = (key: string, q: string, s: string, m: string, w: string | null, title: string, question: string, whyNew: string): ScriptedIdea => ({
  key,
  cards: { question: q, setting: s, method: m, wildcard: w },
  title,
  question,
  whyNew,
});

export const SCRIPTED: ScriptedIdea[] = [
  // ---- home ground, no wildcard (normal and "back to sensible")
  S("s1", "Who decides", "Singapore handball", "Hand-coded video", null,
    "Who commits first on a 7-metre throw?",
    "On 7-metre throws in Singapore's Division One handball, does the goalkeeper or the thrower commit first, and does that change the save rate?",
    "The obvious paper models shot success from tracking data; this one needs only match video a student can code."),
  S("s2", "Under pressure", "Champions League handball", "Hand-coded video", null,
    "Do goalkeepers guess earlier when it's close?",
    "In the last five minutes of close EHF Champions League matches, do goalkeepers move earlier on 7-metre throws than in the rest of the match?",
    "Pressure studies are about football penalties; the handball 7-metre is rarely studied."),
  S("s3", "What changes", "Champions League handball", "Before and after", null,
    "Did the passive-play rule speed up attacks?",
    "Did the latest passive-play rule change shorten attacks in the EHF Champions League, compared with a league that kept the old rule?",
    "Rule-change papers usually look at football or cricket; handball rule changes are rarely evaluated."),
  S("s4", "What it costs", "Singapore handball", "Event study", null,
    "What a two-minute suspension really costs",
    "In Singapore's Division One handball, how many goals does a two-minute suspension cost a team in the minutes after it, compared with the minutes before?",
    "The obvious paper counts suspensions; this one prices them in goals."),
  S("s5", "What's hidden", "Singapore handball", "Event study", null,
    "Does a new coach tighten the defence?",
    "When a Singapore Division One handball team changes coach mid-season, do goals conceded per match fall in the following games, compared with teams that kept their coach?",
    "Coach-change studies are almost all football; handball coach changes are not studied."),
  S("s6", "Who decides", "Champions League handball", "Hand-coded video", null,
    "Do late timeouts actually help?",
    "Do timeouts called in the last ten minutes of EHF Champions League matches improve the next attack, compared with similar attacks without a timeout?",
    "Timeout papers come from basketball; handball timeouts are rarely studied."),

  // ---- further from home, no wildcard (normal deals)
  S("n1", "Who's left out", "Men's netball", "Synthetic twin", null,
    "Why boys leave netball",
    "Do boys who play netball in Singapore schools leave the sport sooner than girls, compared with a synthetic twin built from team sports that offer a men's league?",
    "Gender-gap papers study women in men's sports; this flips it to men in a women's sport."),
  S("n2", "What changes", "The WNBA", "Event study", null,
    "Does a star fill the other team's arena?",
    "When a star joins a WNBA team, do the arenas she visits sell more tickets the next season than arenas visited by teams without a new star?",
    "Star-power papers measure the star's own club; this looks at her opponents' gates."),
  S("n3", "Who decides", "School sport", "Synthetic twin", null,
    "Does the sport school lift national selection?",
    "Are Singapore Sports School graduates more often picked for national teams than similar athletes from mainstream schools, compared through a synthetic control group?",
    "Talent-pathway studies are rare outside big professional leagues; Singapore's single sport school is a natural case."),
  S("n4", "What it costs", "Amateur leagues", "Pool small samples", null,
    "Who pays for a bad fixture list?",
    "In amateur leagues that share school halls, do teams given more late-night or back-to-back fixtures lose more players mid-season?",
    "Scheduling papers optimise elite fixtures; nobody measures what a bad schedule costs an amateur club."),

  // ---- with a wildcard, reach 1 (normal with a wildcard, Go stranger 1)
  S("w1", "What's hidden", "Singapore handball", "Game theory test", "Finance",
    "Do 7-metre throwers spread their risk?",
    "Do handball throwers spread their 7-metre placements like a balanced portfolio, so that no corner pays off more than the others, as game theory predicts?",
    "Game-theory tests of penalty kicks exist for football; the handball 7-metre is untested."),
  S("w2", "Who's left out", "Men's netball", "Ask the coaches", "Behavioural economics",
    "Make the men's team the default",
    "According to Singapore netball coaches, would listing a men's team as the default sign-up option keep more boys playing after school?",
    "Participation papers ask why people quit; this borrows the idea of a default choice to keep them."),
  S("w3", "What changes", "The WNBA", "Event study", "Behavioural economics",
    "Do auto-renewals keep fans after a star leaves?",
    "After a star leaves a WNBA team, do clubs that renew season tickets automatically keep more fans than clubs that ask fans to opt in again?",
    "Attendance studies follow stars; this asks whether a default option holds fans when the star is gone."),

  // ---- wildcard reach 2 (Go stranger 2)
  S("w4", "Who decides", "Singapore handball", "Hand-coded video", "Emergency medicine",
    "Goalkeepers who triage threats",
    "On fast breaks in Singapore's Division One, do handball goalkeepers deal with the most dangerous shooter first, as a triage nurse would, and does that order predict saves?",
    "Goalkeeping studies rate saves; nobody has studied how goalkeepers rank threats before the shot."),
  S("w5", "What's hidden", "School sport", "Pool small samples", "Epidemiology",
    "Does quitting spread through a squad?",
    "In Singapore school teams, does one player quitting make teammates more likely to quit the next term, the way an outbreak spreads between contacts?",
    "Drop-out studies treat each athlete alone; this treats quitting as something that spreads."),
  S("w6", "Who's left out", "Para-athletics", "Ask the coaches", "Emergency medicine",
    "Who waits longest for classification?",
    "Which para-athletes wait longest for a classification panel and miss competitions as a result, and would a triage rule like an emergency ward's shorten the wait?",
    "Para-sport research studies performance; the waiting room before classification is not studied."),

  // ---- wildcard reach 3 (Go stranger 3)
  S("w7", "What's hidden", "Champions League handball", "Hand-coded video", "Intelligence analysis",
    "Can goalkeepers spot a fake?",
    "Can handball goalkeepers tell a real shot from a dummy better than chance, measured with the signal-detection test intelligence analysts use to separate threats from noise?",
    "Save studies count outcomes; signal detection separates skill at spotting fakes from a willingness to guess."),
  S("w8", "Under pressure", "Singapore handball", "Game theory test", "Ecology",
    "Throwers as prey, goalkeepers as predators",
    "When a handball thrower faces the same goalkeeper twice in a match, do they change their target the way prey moves once a predator has found its hiding place?",
    "Learning within a match is untested in handball; predator–prey models give a ready-made test."),
  S("w9", "What it costs", "Amateur leagues", "Ask the coaches", "Air traffic control",
    "One official, too many courts",
    "In amateur leagues that run several matches at once in one hall, do volunteer officials make more errors as the number of courts they watch rises, like a controller with too many planes on screen?",
    "Referee studies look at elite officials; the overloaded amateur official is never measured."),
  S("w10", "Who's left out", "Men's netball", "Pool small samples", "Ecology",
    "Is men's netball an endangered species?",
    "Do men's netball clubs behave like a small population near extinction, where clubs below a certain size disappear within a few seasons?",
    "Participation studies count players; population-survival models ask when a game dies out."),
  S("w11", "Who decides", "The WNBA", "Pool small samples", "Intelligence analysis",
    "Spotting a real breakout rookie",
    "Can the signal-detection approach intelligence analysts use tell real breakout WNBA rookies from early-season noise better than published preseason rankings?",
    "Rookie studies predict careers from college stats; this asks how to separate a real signal from a lucky month."),
];
