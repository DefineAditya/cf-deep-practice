# CF Deep Practice (Codeforces Deep Practice)

[![Manifest V3](https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-blue?style=for-the-badge&logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![Codeforces](https://img.shields.io/badge/Codeforces-Integrated-1f8ac4?style=for-the-badge&logo=codeforces)](https://codeforces.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)

> **A high-stakes, phase-split deliberative practice engine and competitive rating system for Codeforces.**
> Turn random problem solving into structured, measurable, and mathematically accountable algorithmic mastery.

---

## Table of Contents

1. [Executive Overview & Philosophy](#1-executive-overview--philosophy)
2. [The Problem with Traditional CP Practice](#2-the-problem-with-traditional-cp-practice)
3. [The Two-Phase Practice Paradigm](#3-the-two-phase-practice-paradigm)
4. [Operating Modes](#4-operating-modes)
5. [Complete Mathematical Specifications](#5-complete-mathematical-specifications)
   - [Personal Baseline Solve Time](#51-personal-baseline-solve-time)
   - [Speed Score ($S_{\text{speed}}$)](#52-speed-score)
   - [Solution Quality Index (SQI) Decomposition](#53-solution-quality-index-sqi-decomposition)
   - [SQI Letter Grading Scale](#54-sqi-letter-grading-scale)
   - [Competitive Elo Rating Engine](#55-competitive-elo-rating-engine)
   - [Rank Tier Distribution](#56-rank-tier-distribution)
   - [Chronological Recency Biasing](#57-chronological-recency-biasing)
   - [Inactivity Rank Decay](#58-inactivity-rank-decay)
   - [Cold-Zone Metric & Breakthrough Capability](#59-cold-zone-metric--breakthrough-capability)
   - [Automatic Phase & Debug Split Formulation](#510-automatic-phase--debug-split-formulation)
   - [Contest Ledger Pacing Ratio & Bottleneck Detection](#511-contest-ledger-pacing-ratio--bottleneck-detection)
   - [Spaced Repetition Decay & Spacing Schedule](#512-spaced-repetition-decay--spacing-schedule)
6. [Core System Features](#6-core-system-features)
   - [Ranked Matchmaking (Valorant-Style)](#61-ranked-matchmaking-valorant-style)
   - [Custom Virtual Contest Hub](#62-custom-virtual-contest-hub)
   - [Upsolve Debt Lockout](#63-upsolve-debt-lockout)
   - [Spaced Repetition & Revisit Queue](#64-spaced-repetition--revisit-queue)
   - [HUD & Live Problem-Page DOM Injection](#65-hud--live-problem-page-dom-injection)
   - [Comprehensive Analytics Dashboard](#66-comprehensive-analytics-dashboard)
   - [Real Codeforces Contest Ledger Synchronization](#67-real-codeforces-contest-ledger-synchronization)
   - [Smart Toolbar Badges & Cold Re-solve Loop](#68-smart-toolbar-badges--cold-re-solve-loop)
   - [Teach-Back Idea Notes & Tag Mastery Ladder](#69-teach-back-idea-notes--tag-mastery-ladder)
   - [Post-Contest Debrief Markdown Export](#610-post-contest-debrief-markdown-export)
7. [System Architecture & Storage Schema](#7-system-architecture--storage-schema)
8. [Installation & Setup](#8-installation--setup)
9. [Project Directory & File Structure](#9-project-directory--file-structure)
10. [Troubleshooting & Recovery](#10-troubleshooting--recovery)
11. [Limitations & Expectations](#11-limitations--expectations)
12. [Engineering Improvements & Specifications](#12-engineering-improvements--specifications)

---

## 1. Executive Overview & Philosophy

**CF Deep Practice** is an advanced Chrome Extension (Manifest V3) created for competitive programmers, computer science students, and software engineers who want to break through rating plateaus on Codeforces.

Most competitive programmers practice passively: they pick a problem, read the tags, stare at the rating, write code before proving their ideas, submit buggy implementations, and peek at editorials after getting stuck for 10 minutes. This creates an illusion of competence while leaving fundamental conceptual and implementation weaknesses unaddressed.

CF Deep Practice enforces **deliberate practice**:
* **Phase Split**: Rigorously separates algorithmic conception and mathematical proof (Phase 1) from coding and syntax implementation (Phase 2).
* **Information Blinding**: Hides problem ratings and tags during active solving to eliminate cognitive anchoring and confirmation bias.
* **Algorithmic Accountability**: Evaluates every solve using a multi-dimensional metric—the **Solution Quality Index (SQI)**—which penalizes editorial usage, tag hints, logic restarts, and wrong answers.
* **Competitive Elo Ecosystem**: Implements an independent, game-inspired CP Elo rating system that mirrors competitive matchmaking games (Valorant / CS:GO / Chess), complete with placement matches, win streaks, rank tiers (Iron to Radiant), and punishment for messy or abandoned solves.
* **Long-Term Retention**: Employs automated spaced repetition and an unyielding **Upsolve Debt Lockout** that prevents you from practicing new problems until you upsolve past failures.

---

## 2. The Problem with Traditional CP Practice

| Flaw in Traditional Practice | What Actually Happens | How CF Deep Practice Solves It |
| :--- | :--- | :--- |
| **Premature Coding** | Programmers start typing code immediately with only a fuzzy intuition. When it fails, they debug randomly. | **Forced Phase 1 (Thinking & Proof)**: The user must explicitly work through logic and proof before moving to implementation. |
| **Anchoring on Tags & Ratings** | Seeing "DP", "Greedy", or "1900" gives away half the puzzle and leads to reverse-engineering instead of organic problem solving. | **Total Blinding**: Ratings, tags, and editorials are hidden on the Codeforces problem page until the session concludes. |
| **Editorial Addiction** | Opening the editorial after 10–15 minutes rewards dopamine without developing mental endurance. | **Gated Editorial Unlock**: Scaled or timed unlock periods with steep independence penalties on SQI and Elo. |
| **False Solves & Implementation Slop** | Getting Accepted after 7 Wrong Answers is treated the same as a clean, first-try solve. | **SQI Implementation Penalties**: Every Wrong Answer degrades implementation score; logic restarts degrade logic score. |
| **Upsolve Neglect** | Failed problems are quickly forgotten, leaving holes in problem-solving ability. | **Upsolve Debt Lockout**: If you abandon $> 3$ problems across contests or practice, matchmaking and contests are locked. |

---

## 3. The Two-Phase Practice Paradigm

When you open any Codeforces problem page, the extension injects a high-performance HUD overlay right above the problem statement.

```
+---------------------------------------------------------------------------------------+
|  CF Deep Practice        Attempt #1 · Practice Mode         [⚠ Cancel] [Check] [✕ End] |
+---------------------------------------------------------------------------------------+
|  PHASE 1: Think the Logic                                                ⏱ 00:14:32    |
|                                                                                       |
|  [========================== I have the logic → ====================================] |
|                                                                                       |
|  Stuck? [Show Tag Hint]                                  [editorial unlock: in 05:28] |
+---------------------------------------------------------------------------------------+
```

### Phase 1: Algorithmic Logic & Proof
* **Objective**: Devise the core algorithm, identify edge cases, prove correctness mathematically (or through invariants), and establish time/space complexity constraints.
* **Interface**:
  - Independent Phase 1 stopwatch.
  - Problem tags and rating are completely blinded.
  - Editorial link is hidden behind a configurable countdown timer or unlock mode.
  - Optional **Tag Hint**: Reveals problem tags with a controlled $-30\%$ independence penalty on SQI.
* **Transition**: When you are completely confident in your logic, click **"I have the logic →"**. The Phase 1 duration is locked, and Phase 2 begins.

### Phase 2: Implementation & Coding
* **Objective**: Write clean, bug-free, modular code and submit it to Codeforces.
* **Interface**:
  - Displays Phase 1 duration alongside the active Phase 2 timer.
  - Submissions are automatically detected via background polling of the Codeforces API.
  - Displays live verdict chips: `OK`, `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, etc.
* **The "Logic Was Wrong" Mechanism**:
  - If your submission fails and you realize your fundamental idea was flawed (not just an implementation bug), click **"✗ Logic was wrong — restart attempt"**.
  - The current attempt is marked as failed (`phase1Correct = false`).
  - A new attempt is created, returning you to Phase 1.
  - A **Logic Score Penalty** and potential **False Proof Penalty** are logged.

---

## 4. Operating Modes

CF Deep Practice offers three distinct practice modes:

### 1. Practice Mode (Standard Deliberate Practice)
- **Purpose**: Everyday deliberate practice and skill building.
- **Features**: Phase 1 & 2 split, tag hints, gated editorials, SQI scoring, and full CP Elo rating progression.
- **Outcomes**: AC updates personal baselines, adjusts Elo, and clears upsolve debt if applicable.

### 2. Contest Mode (Virtual Simulation)
- **Purpose**: High-intensity simulation matching real contest conditions.
- **Features**:
  - Hard countdown timer for the problem/contest.
  - Tag hints and editorial unlocks are **disabled**.
  - Higher Elo volatility ($K = 32$).
  - If the timer expires before you solve the problem, the session is marked as `abandoned` and added to Upsolve Debt.

### 3. Learning Mode (Study & Upsolving)
- **Purpose**: Studying topics outside your current rating comfort zone, reading editorials, and learning unfamiliar algorithms.
- **Features**:
  - Editorial is available from second zero.
  - **Unrated**: Does not affect your CP Elo, winrate, or baseline statistics.
  - Automatically enrolled into the **Spaced Repetition Revisit Queue** so you re-solve it independently later.

---

## 5. Complete Mathematical Specifications

### 5.1. Personal Baseline Solve Time

To determine if you solved a problem quickly or slowly, the system dynamically calculates your personal median solve time for problems of similar difficulty, rather than using arbitrary static thresholds.

#### Primary Band Calculation
To align with Codeforces standard 100-point rating intervals, target ratings are rounded to the nearest 100 first: $R_{\text{target\_rounded}} = \text{round}(R_{\text{target}} / 100) \times 100$.

The system gathers all prior clean solves ($s \in \text{Sessions}$) satisfying:
$$\text{Status}(s) = \text{AC} \quad \wedge \quad \text{SQI}(s) \ge 60 \quad \wedge \quad |R_{\text{problem}}(s) - R_{\text{target\_rounded}}| \le 100$$

If $|\text{Band}| \ge 5$, the personal baseline is the median solve time of this band:
$$T_{\text{baseline}} = \text{Median}\Big(\big\{T_{\text{solve}}(s) \mid s \in \text{Band}\big\}\Big)$$
* **Confidence Level**:
  - $\ge 10$ solves in band: `high`
  - $5$ to $9$ solves in band: `medium`

#### Sparse-Data Fallback (Normalized Median Scaling)
If $|\text{Band}| < 5$ but at least 3 clean AC solves exist across your entire history, the system scales your global median solve time using a log-normal rating exponent:
$$T_{\text{baseline}} = T_{\text{global\_median}} \cdot 2^{\frac{R_{\text{target}} - R_{\text{median\_problem}}}{400}}$$
* **Confidence Level**: `low`
* If $< 3$ clean AC solves exist globally: $T_{\text{baseline}} = \text{null}$ (`confidence: "none"`).

---

### 5.2. Speed Score

Given a solve time $T_{\text{solve}}$ and baseline $T_{\text{baseline}}$, the time ratio is:
$$r = \frac{T_{\text{solve}}}{T_{\text{baseline}}}$$

The continuous speed score $S_{\text{speed}} \in [0, 1]$ is computed as:
$$S_{\text{speed}} = \text{clamp}\left(1 - \frac{r - 0.5}{1.5}, \, 0, \, 1\right)$$

* $r \le 0.5$ (solved in $\le 50\%$ of baseline time) $\implies S_{\text{speed}} = 1.0$ (Max Speed)
* $r = 1.0$ (solved exactly at baseline time) $\implies S_{\text{speed}} = 0.67$
* $r \ge 2.0$ (took double baseline time or longer) $\implies S_{\text{speed}} = 0.0$

---

### 5.3. Solution Quality Index (SQI) Decomposition

The **Solution Quality Index (SQI)** is a comprehensive 0–100 score reflecting the intellectual purity, speed, and precision of a solve.

$$\text{SQI}_{\text{raw}} = \Big(w_{\text{speed}} S_{\text{speed}} + w_{\text{indep}} S_{\text{indep}} + w_{\text{logic}} S_{\text{logic}} + w_{\text{impl}} S_{\text{impl}}\Big) \times 100$$

#### Component Weights

| Mode | $w_{\text{speed}}$ | $w_{\text{indep}}$ | $w_{\text{logic}}$ | $w_{\text{impl}}$ |
| :--- | :---: | :---: | :---: | :---: |
| **Practice Mode** | 0.55 | 0.15 | 0.15 | 0.15 |
| **Contest Mode** | 0.55 | 0.00 | 0.15 | 0.30 |

#### Component Formulations

1. **Independence Score ($S_{\text{indep}}$)**:
   $$S_{\text{indep}} = \begin{cases} 
   1.0 & \text{No hints, no editorial} \\
   0.7 & \text{Tag hint used} \\
   0.3 & \text{Editorial opened, but problem completed} \\
   0.0 & \text{Gave up and opened editorial}
   \end{cases}$$

2. **Logic Score ($S_{\text{logic}}$)**:
   Based on the number of Phase 1 logic attempts ($N_{\text{attempts}}$):
   $$S_{\text{logic\_base}} = \max\Big(0.1, \, 1 - 0.30 \cdot (N_{\text{attempts}} - 1)\Big)$$

   * **False Proof Penalty**: If you spent substantial time coding in Phase 2 ($T_{P2} > 2 \cdot T_{P1}$, with $T_{P1} > 30\text{s}$) and received Wrong Answer submissions, it indicates you implemented without a rigorous proof:
     $$S_{\text{logic}} = S_{\text{logic\_base}} \times 0.50 \quad (\text{if False Proof detected})$$

3. **Implementation Score ($S_{\text{impl}}$)**:
   Penalizes non-Accepted submissions (WA, TLE, MLE, RTE):
   $$S_{\text{impl}} = \max\Big(0, \, 1 - 0.20 \cdot N_{\text{WA}}\Big)$$
   * 0 non-AC submissions $\implies S_{\text{impl}} = 1.0$
   * 5+ non-AC submissions $\implies S_{\text{impl}} = 0.0$

4. **Non-AC Penalty Ceiling**:
   If a session ends without an Accepted verdict (`gave_up` or `abandoned`):
   $$\text{SQI} = \min\big(\text{SQI}_{\text{raw}}, \, 20.0\big)$$
   If a problem was abandoned without effort: $\text{SQI} = 0$.

---

### 5.4. SQI Letter Grading Scale

| Tier Grade | SQI Range | Classification | Color Hex | Meaning |
| :---: | :---: | :---: | :---: | :--- |
| **S** | $\ge 90.0$ | **God Tier** | `#FFD700` | Flawless first-try solve well under baseline time with pure logic. |
| **A** | $80.0 - 89.9$ | **Sharp** | `#00FF88` | Clean solve, excellent logic, minor time or 1 WA penalty. |
| **B** | $70.0 - 79.9$ | **Solid** | `#00D4FF` | Solid performance; acceptable speed and proof structure. |
| **C** | $60.0 - 69.9$ | **Functional** | `#A855F7` | Problem solved, but took noticeable time, multiple attempts, or WAs. |
| **D** | $40.0 - 59.9$ | **Messy** | `#FF8C00` | Heavy implementation bugs, false proofs, or hints required. |
| **F** | $< 40.0$ | **Loss** | `#FF4444` | Abandoned, gave up, or unacceptably sloppy execution. |

---

### 5.5. Competitive Elo Rating Engine

Rather than relying solely on Codeforces rating changes (which depend on contest frequency, server queues, and rating volatility), CF Deep Practice runs an **internal competitive CP Elo rating** calibrated to your daily practice.

#### Problem Elo Adjustment ($R_{\text{problem}}$)
Codeforces official ratings are used as baseline, but adjusted dynamically based on your historical mastery in that rating tier. The problem rating is rounded to the nearest 100 first ($R_{\text{base}} = \text{round}(R_{\text{CF}} / 100) \times 100$), and the band includes all prior solves where $|R_{\text{problem}}(s) - R_{\text{base}}| \le 100$:
$$R_{\text{problem}} = R_{\text{CF}} + \begin{cases} 
+50 & \text{if } \text{AvgSQI}(\text{Band}) < 60 \text{ (You struggle at this tier)} \\
-100 & \text{if } \text{AvgSQI}(\text{Band}) > 80 \text{ (You have mastered this tier)} \\
0 & \text{otherwise}
\end{cases}$$

#### Continuous Actual Score Mapping ($S_{\text{actual}}$)
To eliminate abrupt rating cliffs, SQI is mapped continuously to an actual match score $S_{\text{actual}} \in [0, 1]$:
$$S_{\text{actual}} = \begin{cases}
1.0 & \text{if } \text{SQI} \ge 90 \\
0.75 + \left(\frac{\text{SQI} - 75}{15}\right) \cdot 0.25 & \text{if } 75 \le \text{SQI} < 90 \\
0.50 + \left(\frac{\text{SQI} - 60}{15}\right) \cdot 0.25 & \text{if } 60 \le \text{SQI} < 75 \\
0.25 + \left(\frac{\text{SQI} - 40}{20}\right) \cdot 0.25 & \text{if } 40 \le \text{SQI} < 60 \\
\left(\frac{\max(0, \text{SQI})}{40}\right) \cdot 0.25 & \text{if } \text{SQI} < 40
\end{cases}$$

#### Logistic Expected Score ($E$)
The expected outcome against the problem is modeled via the logistic curve:
$$E = \frac{1}{1 + 10^{\frac{R_{\text{problem}} - R_{\text{user}}}{1200}}}$$

#### Dynamic K-Factor and Streak Multiplier
The responsiveness of Elo adjustment depends on practice mode and your winning streak ($S_{\text{actual}} \ge 0.75$):
$$K_{\text{base}} = \begin{cases} 32 & \text{Contest Mode} \\ 16 & \text{Practice Mode} \end{cases}$$

$$M_{\text{streak}} = \begin{cases}
1.50 & \text{if Streak} \ge 10 \\
1.35 & \text{if Streak} \ge 6 \\
1.20 & \text{if Streak} \ge 3 \\
1.00 & \text{otherwise}
\end{cases}$$

$$K = K_{\text{base}} \times M_{\text{streak}}$$

#### Elo Delta with Asymmetric Loss Amplification
$$\Delta = K \cdot (S_{\text{actual}} - E)$$

* **Punishment for Sloppiness**: If you perform poorly ($\text{SQI} < 60$) and lose rating ($\Delta < 0$), the penalty is amplified by $1.4\times$:
  $$\Delta \leftarrow \Delta \cdot 1.4 \quad (\text{if } \Delta < 0 \text{ and } \text{SQI} < 60)$$
  This creates high psychological stakes: you cannot coast through problems with low effort without risking rank demotion.

* **Placement Phase**: Your first 10 sessions are unrated ($\Delta = 0$) to establish an initial calibration without skewing your baseline rank.
* **Rating Floor**: Absolute minimum rating is capped at $800$.

---

### 5.6. Rank Tier Distribution

CF Deep Practice features a competitive rank tier hierarchy styled after modern competitive games:

```
  IRON       BRONZE      SILVER       GOLD       PLATINUM     DIAMOND     ASCENDANT    IMMORTAL     RADIANT
 0 - 1499   1500-1599   1600-1749   1750-1949   1950-2199   2200-2449   2450-2699   2700-2999    3000+
```

| Rank Tier | Elo Range | Theme Color | Meaning |
| :--- | :---: | :---: | :--- |
| **Iron** | 0 – 1499 | `#8B8B8B` | Developing core fundamentals and syntax confidence. |
| **Bronze** | 1500 – 1599 | `#CD7F32` | Standard baseline CP practitioner. |
| **Silver** | 1600 – 1749 | `#C0C0C0` | Consistent Div. 2 A/B solver; expanding algorithmic breadth. |
| **Gold** | 1750 – 1949 | `#FFD700` | Solid Div. 2 C solver; competent with standard data structures. |
| **Platinum** | 1950 – 2199 | `#4ECDC4` | Candidate Master level; strong speed and mathematical maturity. |
| **Diamond** | 2200 – 2449 | `#A855F7` | Master tier; sharp implementation and advanced problem solving. |
| **Ascendant**| 2450 – 2699 | `#22C55E` | Grandmaster calibre; high contest consistency. |
| **Immortal** | 2700 – 2999 | `#EF4444` | International Grandmaster level; elite problem solver. |
| **Radiant**  | 3000+ | `#FFD700` (Animated) | Legendary tier; world-class competitive programmer. |

---

### 5.7. Chronological Recency Biasing

Codeforces problems from 2012 (e.g. contest 150) have drastically different problem styles and pedagogical value compared to modern rounds (e.g. contest 2000+).

To prevent older problems from dominating candidate pools while preserving variety, problem selection utilizes a **polynomial probability distribution** based on `contestId`:

$$W(p) = \Big(\max(1, \, \text{contestId}(p))\Big)^{2.5}$$

$$P(p_i) = \frac{W(p_i)}{\sum_{j=1}^{N} W(p_j)}$$

#### Mathematical Impact:
* A modern problem from Contest 2050 has weight $\approx 2050^{2.5} \approx 190 \times 10^6$.
* A classic problem from Contest 1000 has weight $\approx 1000^{2.5} \approx 31.6 \times 10^6$.
* An ancient problem from Contest 200 has weight $\approx 200^{2.5} \approx 0.56 \times 10^6$.
* **Result**: Modern problems (~1800–2100+) are chosen $\approx 85\%$ of the time, mid-era problems $\approx 14.7\%$ of the time, and ancient problems $(< 200)$ $< 0.3\%$ of the time.

#### Novelty & Special Problem Filtering
All candidate generation explicitly excludes non-standard problems:
- Tags starting with `*` (e.g., `*special`, `*combine-tags-by-or`).
- Tags containing `special`.
- Contests or titles containing `April Fool`, `Kotlin`, or `Q#`.

---

### 5.8. Inactivity Rank Decay

To encourage continuous practice, an automated background check (`elo_decay_check`) runs daily:
- If $> 7$ consecutive days have elapsed since your last practice session:
  $$\text{cpElo} \leftarrow \max(800, \, \text{cpElo} - 5)$$
- A desktop notification informs you of the decay.

---

### 5.9. Cold-Zone Metric & Breakthrough Capability

While the Solution Quality Index (SQI) measures execution quality relative to your personal median solve time, personal baselines adapt to your comfort zone. The **Cold-Zone (CZ)** metric provides an **absolute, unassisted measure of breakthrough capability** in your next rating tier.

#### Reference Rating ($R_{\text{ref}}$)
The anchor for the Cold Zone is defined dynamically or manually:
* **Live CF Rating Mode (`cf`)**: Synchronizes with your official live Codeforces rating via the user info API.
* **Manual Reference Mode (`manual`)**: Allows setting an explicit target rating (e.g. $1600$) to train specifically for a target division.

#### Cold Band Definition
To align with Codeforces standard problem ratings (which always occur in multiples of 100), the reference rating $R_{\text{ref}}$ is **rounded to the nearest 100 first**:
$$R_{\text{ref\_rounded}} = \text{round}\left(\frac{R_{\text{ref}}}{100}\right) \times 100$$

The target breakthrough band spans from $+100$ to $+200$ above this rounded reference:
$$B_{\text{cold}} = [R_{\text{ref\_rounded}} + \Delta_{\text{low}}, \, R_{\text{ref\_rounded}} + \Delta_{\text{high}}] \quad (\text{default: } [R_{\text{ref\_rounded}} + 100, \, R_{\text{ref\_rounded}} + 200])$$

*Example*: If your live CF rating or CP Elo is $1568$, it rounds to $1600$. The Cold Zone band is then calculated as $[1600 + 100, \, 1600 + 200] = [1700, 1800]$, capturing Codeforces 1700 and 1800 problems cleanly rather than fractional bounds like $[1668, 1768]$.

#### The Cold Solve Condition ($\text{isCold}(s)$)
A session $s$ is formally classified as a **Cold Solve** if and only if all seven conditions hold:
1. $\text{Mode}(s) \in \{\text{practice}, \text{contest}\}$ (Learning mode solves do not qualify).
2. $\text{Status}(s) = \text{AC}$ (Must be Accepted).
3. $\text{HintUsed}(s) = \text{false}$ (Problem tags were never unblinded).
4. $\text{EditorialOpened}(s) = \text{false}$ (Editorial was never viewed).
5. $\text{UnseenAtStart}(s) = \text{true}$ (Problem was never previously solved on Codeforces).
6. $\text{IsRevisit}(s) = \text{false}$ (Original solve, not a spaced repetition review).
7. $R_{\text{problem}}(s) \in B_{\text{cold}}$ (Problem rating is inside the cold band).

#### The Fast Condition ($\text{isFast}(s)$)
To differentiate deep contemplation from crisp, contest-ready mastery:
$$T_{\text{active}}(s) \le T_{\text{cap}} \quad (\text{default: } 45 \text{ minutes})$$

#### The Cold-Zone Solve
$$\text{isColdZone}(s) \iff \text{isCold}(s) \land \text{isFast}(s)$$

#### Weekly 6-Bucket Accounting
Every deliberate practice session during the current week (Monday 00:00:00 to Sunday 23:59:59) is partitioned into exactly one mutually exclusive bucket:
1. **Cold Zone (`cz`)**: In-band, unaided solve in $\le 45$ min.
2. **Cold, Slow (`cold_slow`)**: In-band, unaided solve taking $> 45$ min.
3. **Aided in Band (`aided_in_band`)**: In-band solve where tag hints or editorial were opened.
4. **Below Band (`below_band`)**: Solve below $R_{\text{ref}} + \Delta_{\text{low}}$ (warm-up / maintenance).
5. **Above Band (`above_band`)**: Unaided solve above $R_{\text{ref}} + \Delta_{\text{high}}$ (aspirational reach).
6. **Not Solved (`not_solved`)**: Abandoned, gave up, or expired without an Accepted verdict.

---

### 5.10. Automatic Phase & Debug Split Formulation

Traditional training platforms cannot distinguish between pure algorithm conception, fluent implementation, and chaotic debugging. CF Deep Practice solves this with **zero user friction**: rather than requiring manual button clicks during high-intensity coding, time allocations are mathematically reconstructed from submission metadata.

#### Mathematical Span with Pause Invariance
Given an interval $[a, b]$ and a set of pause intervals $P = \{[p_{j, \text{start}}, p_{j, \text{end}}]\}$, the active non-paused span is:
$$\text{span}(a, b, P) = \max\left(0, \, (b - a) - \sum_{j} \max\big(0, \, \min(b, p_{j, \text{end}}) - \max(a, p_{j, \text{start}})\big)\right)$$

#### Component Breakdown for Attempt $i$
Let $p_{1}$ be Phase 1 start, $p_{2}$ be Phase 2 start, $t_{\text{first}}$ be the first submission timestamp at or after $p_{2} - 60\text{s}$, and $t_{\text{ac}}$ be the first Accepted submission timestamp (or attempt termination $t_{\text{end}}$):

1. **Think Time**:
   $$\text{Think} = \text{span}(p_{1}, p_{2}, P)$$
2. **Implementation Time**:
   $$\text{Implement} = \text{span}\big(p_{2}, \, \max(p_{2}, t_{\text{first}}), \, P\big)$$
3. **Debug Time**:
   $$\text{Debug} = \begin{cases} 
   0 & \text{if first submission is } \text{OK} \\ 
   \text{span}\big(\max(p_{2}, t_{\text{first}}), \, t_{\text{ac}}, \, P\big) & \text{otherwise} 
   \end{cases}$$
4. **Wrong Logic Time**:
   If the attempt concluded with the user clicking "Logic was wrong":
   $$\text{WrongLogic} = \text{Implement} + \text{Debug}, \quad \text{Implement} \leftarrow 0, \quad \text{Debug} \leftarrow 0$$

#### Reconciliation & Tolerance
Every session guarantees conservation of time:
$$\Big|\sum (\text{Think} + \text{Implement} + \text{Debug} + \text{WrongLogic}) - T_{\text{active}}\Big| \le 1000\text{ms}$$
Any discrepancy exceeding $1000\text{ms}$ automatically triggers the `reconcile_gap` telemetry flag. Submissions recorded up to $60\text{s}$ prior to $p_{2}$ due to local clock differences are accommodated with the `clock_skew` flag.

#### Debug Share ($\delta$) & Pacing Warning
$$\delta = \frac{\text{Debug}}{\text{Implement} + \text{Debug}}$$
* $\delta > 35\%$: Flagged with a warning on the Dashboard stat card.
* $\delta > 50\%$: Problem tagged as `DEBUG-HEAVY` in the session history table, alerting you that implementation bugs doubled your coding duration.

---

### 5.11. Contest Ledger Pacing Ratio & Bottleneck Detection

Deliberate practice can feel effortless when there is no ticking contest countdown or live scoreboard. The **Contest Ledger** synchronizes your official rated Codeforces contests with your practice history to compute exact pacing ratios.

#### Incremental Contest Solve Time
In real rounds, Codeforces submissions report cumulative time from contest start ($T_{\text{contest\_start}}$). For problem solutions ordered by solve timestamp $t_1 \le t_2 \le \dots \le t_k$:
$$\Delta t_1 = t_1$$
$$\Delta t_i = t_i - t_{i-1} \quad (i \ge 2)$$
This isolates the exact marginal minutes spent finding and implementing solution $i$.

#### Unused Minutes Metric
$$T_{\text{unused}} = \max\left(0, \, T_{\text{contest\_duration}} - t_k\right)$$
Tracking the median unused minutes across recent rounds exposes pacing discipline: large unused time with unsolved problems signals premature resignation, while 0 unused minutes signals clock starvation.

#### Practice vs Contest Ratio
For every 100-point rating bucket $B \in \{1200, 1300, \dots, 2400\}$ where $n_{\text{contest}} \ge 3$ and $n_{\text{practice}} \ge 3$:
$$\text{Ratio}(B) = \frac{\text{Median}\big(\{\Delta t_i \mid R(p_i) \in B, p_i \in \text{Real Contests}\}\big)}{\text{Median}\big(\{T_{\text{solve}}(s) \mid R(p_s) \in B, s \in \text{Clean Practice AC}\}\big)}$$

#### The 1.5x Bottleneck Flag
$$\text{Flagged}(B) \iff \text{Ratio}(B) \ge 1.5$$
* A ratio of $1.0$ indicates identical pacing between practice and live competition.
* A ratio $\ge 1.5$ (highlighted in red on the dashboard) proves that contest conditions cost you $\ge 50\%$ more time at that rating tier.

---

### 5.12. Spaced Repetition Decay & Spacing Schedule

Problems that required editorial assistance or exhibited low SQI are placed on an exponential spacing ladder: $[3\text{d}, 7\text{d}, 14\text{d}]$.

#### Due Date Equation
$$\text{DueAt} = t_{\text{last\_solve}} + I_{\text{stage}} \cdot 86,400,000\text{ms}$$

#### Revisit Status Tiers
Let $T_{\text{late}} = t_{\text{now}} - \text{DueAt}$:
* **Due**: $T_{\text{late}} < 2\text{ days}$ (Scheduled for active review).
* **Late**: $2\text{ days} \le T_{\text{late}} \le 5\text{ days}$ (Warning state).
* **Overdue**: $T_{\text{late}} > 5\text{ days}$ (Critical retention risk).

#### Promotion & Decay Transition Function
When a revisit session is completed:
$$\text{NewStage} = \begin{cases}
I_{\text{next}} & \text{if } \text{Status} = \text{AC} \land \text{EditorialOpened} = \text{false} \land \text{HintUsed} = \text{false} \land \text{SQI} \ge 70 \\
\text{Mastered (Remove)} & \text{if } I_{\text{stage}} = 14\text{d} \land \text{Clean AC} \\
I_0 \, (3\text{d}) & \text{otherwise (Aided, Low SQI, or Learning Mode)}
\end{cases}$$

---

## 6. Core System Features

### 6.1. Ranked Matchmaking (Valorant-Style)

Accessible via the extension popup or the **"FIND MATCH"** button on the Dashboard.

* **Rating Band**: Your in-app CP Elo $R_{\text{user}}$ is rounded to the nearest 100 first ($R_{\text{rounded}} = \text{round}(R_{\text{user}} / 100) \times 100$). The matchmaking engine then finds unsolved problems in the window $[R_{\text{rounded}} - 50, \, R_{\text{rounded}} + 200]$ (e.g., an Elo of $1568$ rounds to $1600$, targeting problems in $[1550, 1800]$, capturing standard Codeforces $1600$, $1700$, and $1800$ problems).
* **Targeting Weak Tags**: Automatically analyzes your lowest 25% mastery tags across historical sessions and prioritizes problems with those tags to fix conceptual holes.
* **Smart Widening**: If no problems are found, it gradually expands the rating window by $\pm 100$ increments (up to 3 attempts).
* **Reroll Controls**: You are granted up to 3 rerolls per matchmaking session if you want to swap out a problem before starting.

---

### 6.2. Custom Virtual Contest Hub

Run completely custom virtual contests directly inside your browser.

```
+--------------------------------------------------------------------------------------------------+
| NEW CONTEST                                                                                      |
| Duration: [ 180 ] min   Problems: [ 7 ]   Difficulty Center: [ My Elo + 100 ]   Override ID: [ ] |
|                                                                                                  |
| [Problem Customization (Optional)]                                                               |
| Global: Rating [ 1600 ]   Tag [ dp ]   QIDs [ 1950A, 1950B, 1950C ]                              |
| Slot A: Auto (1500) | Slot B: Auto (1600) | Slot C: Tag: greedy | Slot D: QID: 1800E               |
|                                                                                                  |
| [Generate Problem Set] -> [START CONTEST]                                                        |
+--------------------------------------------------------------------------------------------------+
```

* **Custom Problem Generation**:
  - Automatically builds balanced sets (e.g., 2 Easy, 2 Medium, 2 Hard, 1 Reach) centered on your Elo. Your CP Elo is rounded to the nearest 100 first before applying difficulty offsets (e.g., an Elo of $1568$ with offset $+100$ centers at $1600 + 100 = 1700$, generating problem slots aligned to standard Codeforces ratings: $1500$, $1700$, $1900$, $2100$).
  - Supports slot-by-slot overrides: specify explicit Rating, Tag, or exact Question ID (e.g. `1950A`).
  - True Virtual Participation mode: input any Contest ID (e.g. `1950`) to generate the exact contest round.
* **Interactive Contest Runner**:
  - Clean sidebar displaying slots A, B, C... with live solve statuses and active timers.
  - **Slot Replacement (`↺`)**: If an unwanted problem appears in an active contest, click `↺` next to that slot to immediately swap it for an equivalent non-special problem.
  - **Pause / Resume**: Need a break? Pause the contest. Time spent paused is excluded from problem solve durations and contest active time.
  - **Discard Contest (No Penalty)**: Terminate an active contest immediately with zero Elo loss and zero upsolve debt.
  - **Contest SQI & Elo**: Computes a rating-weighted SQI across all solved problems and applies a combined net Elo delta.
  - **Past Contest Deletion**: Delete past contests from the Dashboard to revert their net Elo changes automatically.

---

### 6.3. Upsolve Debt Lockout

Abandoning problems is the primary cause of stagnant skill. CF Deep Practice treats abandoned problems as **intellectual debt**.

* If a problem is abandoned during a contest or practice session, its ID is pushed to `upsolve_debt`.
* **Lockout Rule**: If `upsolve_debt.length > 3`, the **FIND MATCH** button and **Generate Problem Set** buttons are disabled, and a lockout banner is displayed.
* **Clearance**: You must navigate to those problems and achieve an Accepted solve in Practice Mode to clear your debt.

---

### 6.4. Spaced Repetition & Revisit Queue

Problems solved with difficulty are automatically scheduled for spaced review to ensure durable retention.

* **Automatic Enrollment**:
  - Solved with Editorial opened.
  - Required $\ge 2$ logic attempts.
  - Marked as `gave_up`.
  - Solved in Learning Mode.
* **Interval Ladder**: Schedules reviews at $[+3, +7, +14]$ days by default.
* **Promotion Rule**:
  - Re-solving with clean $\text{SQI} \ge 70$ advances to the next interval.
  - Completing the 14-day review removes the problem from the queue.
  - Solving with $\text{SQI} < 70$ or in Learning Mode resets the interval to Day 3.

---

### 6.5. HUD & Live Problem-Page DOM Injection

The content script (`content/problem-page.js`) seamlessly integrates with Codeforces problem pages:
* Operates on standard problemset URLs (`/problemset/problem/*/*`), contest URLs (`/contest/*/problem/*`), Gym rounds (`/gym/*/problem/*`), and Group contests.
* Blinds ratings and tag boxes using CSS encapsulation (`.cfp-hidden`).
* Dark mode automatic detection (adapts to Codeforces dark themes).
* Background submission polling: Automatically detects verdicts (`OK`, `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, etc.) without requiring manual page refreshes.
* Emergency Cancel button: Discard a session with no penalty if Codeforces judges are queueing indefinitely.

---

### 6.6. Comprehensive Analytics Dashboard

Open the Dashboard via the extension options or popup to inspect comprehensive training analytics:

1. **Rank Hero Section**: Current CP Elo, animated progress track toward the next tier, and recent match history feed.
2. **Key Metric Cards**: Total Sessions, Win Rate ($\ge A$ tier solves), Day Streak, Average SQI, and **Median Debug Share** (last 20 ACs with warning if $> 35\%$).
3. **Cold Zone Hero Card (Spec 01)**:
   - Weekly CZ progress (`solves / target`).
   - Real-time 6-bucket breakdown tally (`cz`, `cold_slow`, `aided_in_band`, `below_band`, `above_band`, `not_solved`).
   - 8-week historical trend chart with weekly target threshold line.
4. **Interactive Charts (Chart.js)**:
   - **Elo Trendline**: Historical rating progression annotated with rank tier bands.
   - **Think / Implement / Debug Split (Spec 02)**: 4-segment stacked bar chart illustrating medians per rating tier (Think, Implement, Debug, Wrong Logic).
   - **Top 5 Tags by Median Debug Share**: Identifies topics prone to implementation bugs.
   - **Tag Mastery Ladder (L0–L4)**: Weakest-first diagnostic table tracking cold solves, fast solves, teach-back notes, and last solve dates.
   - **Tag Performance Matrix**: Solves, Average SQI, Average Time, and Editorial Dependence Rate per topic tag.
   - **Wrong Answer Distribution**: Histogram of submissions before Accepted.
   - **Rolling 7-Session SQI Moving Average**: Performance trend over your last 7 solves.
5. **Baseline Calculator**: Interactive tool allowing you to enter any rating (e.g. `1600`) to compute your current personal baseline solve time and data confidence level.

---

### 6.7. Real Codeforces Contest Ledger Synchronization

The Contest Ledger bridges the gap between solitary practice and real rated rounds.

* **Automatic Synchronization**: Background service worker polls user rated contest submissions on startup and on a 12-hour background alarm, or on-demand via the **"Sync Real Contest Ledger"** button.
* **Contestant-Only Isolation**: Filters out out-of-competition, practice, and virtual submissions to ensure statistics reflect authentic round conditions.
* **Marginal Solve Times & Unused Clock**: Automatically sorts submissions chronologically, computes incremental minutes spent per problem ($\Delta t_i$), and tracks remaining unused minutes on the contest clock.
* **Contest vs Practice Solve Time Chart**: Side-by-side grouped bar chart comparing your live contest solve times against practice baselines across 100-point difficulty tiers.
* **Pacing Bottleneck Flags**: Highlights in crimson any tier where contest solve time is $\ge 1.5\times$ your practice solve time, exposing specific topics where contest anxiety or time pressure degrades execution.
* **Expandable Round Breakdown**: View exact problem-by-problem performance, solve times, and non-OK attempt counts for every past round.

---

### 6.8. Smart Toolbar Badges & Cold Re-solve Loop

Stay aware of spaced repetition obligations without needing to open the dashboard.

* **Dynamic Badge Display**: Extension toolbar icon displays the exact count of pending revisit items.
* **Color-Coded Urgency**:
  - **Blue** (Default): Items scheduled for today ($< 2$ days late).
  - **Amber (`#FFAA00`)**: Items $2–5$ days past due.
  - **Crimson (`#FF4655`)**: Items $> 5$ days overdue.
* **Daily Browser Notification**: Dispatches a non-intrusive reminder when items transition into late or overdue states.
* **One-Click Cold Re-Solve**:
  - The extension popup lists due items with a single **"Cold re-solve"** button.
  - Clicking launches the problem page directly with blinded tags and ratings, pre-flagged as `isRevisit: true`.
  - Solving cleanly ($\text{SQI} \ge 70$, no hints, no editorial) advances the problem to the next stage ($3\text{d} \to 7\text{d} \to 14\text{d}$), eventually removing it upon mastering the 14-day review.
  - Aided or low-SQI solves decay the item back to Day 3.
* **Combined Debt Guard**: Popup highlights combined intellectual debt if you accumulate both upsolve debt and overdue revisits.

---

### 6.9. Teach-Back Idea Notes & Tag Mastery Ladder

Solving hard problems leaves perishable insights. CF Deep Practice anchors key concepts into long-term memory via the **Teach-Back Loop**.

* **Post-AC Idea Prompt**: When you achieve an in-band or reach AC solve without editorial assistance, the completion card prompts for a 1–2 sentence `ideaNote` summarizing the core invariant or reduction.
* **5-Level Mastery Ladder (L0 to L4)**:
  - **L0 (Unattempted)**: No recorded practice or contest solves with this tag.
  - **L1 (Exposed)**: Attempted or solved only with editorial/learning assistance.
  - **L2 (Competent)**: At least one Accepted practice or contest solve.
  - **L3 (Proficient)**: At least 3 cold solves, with $\ge 2$ fast ($\le 45$m) and $\ge 2$ documented idea notes.
  - **L4 (Mastered)**: Satisfies L3 criteria AND successfully passed a cold revisit solve $\ge 14$ days after the original solve.
* **Weakest-First Prioritization**: The dashboard mastery table sorts tags ascending by level (L0 $\to$ L4), ensuring you immediately see your lowest-competence topics.

---

### 6.10. Post-Contest Debrief Markdown Export

After completing any custom virtual contest, click **"Copy Debrief Markdown"** in the contest completion screen to generate a formatted debrief table for your training journal or Notion log:

```markdown
### Contest Debrief (2026-11-30)
| Slot | Problem | Rating | Think | Implement | Debug | Non-OK |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| A | 1950A | 800 | 01:45 | 03:10 | 00:00 | 0 |
| B | 1950B | 1100 | 04:12 | 05:30 | 02:15 | 1 |
| C | 1950C | 1300 | 08:30 | 07:45 | 06:12 | 2 |
```

---

## 7. System Architecture & Storage Schema

```
+--------------------------------------------------------------------------------------------------+
|                                    CHROME BROWSER ENVIRONMENT                                    |
|                                                                                                  |
|   +--------------------------+  chrome.alarms   +--------------------------------------------+   |
|   | Background ServiceWorker | <--------------> | Alarms: submission_poll, revisit_check,    |   |
|   | background/              |                  |         elo_decay_check, solve_history_sync|   |
|   |   service-worker.js      | <--------------> | Codeforces API (https://codeforces.com/api)|   |
|   +--------------------------+                  +--------------------------------------------+   |
|         ^              ^                                                                         |
|         | messaging    | storage.local                                                           |
|         v              v                                                                         |
|   +------------------------------------------------------------------------------------------+   |
|   | Shared Storage Layer (utils/storage.js)                                                  |   |
|   | Schema: settings | sessions | active_session | active_contest | contests | upsolve_debt   |   |
|   +------------------------------------------------------------------------------------------+   |
|         ^              ^                     ^                          ^                        |
|         |              |                     |                          |                        |
|   +------------+ +-------------+    +------------------+     +-----------------------+           |
|   | DOM Script | | Popup UI    |    | Matchmaking Hub  |     | Contest & Dashboard   |           |
|   | content/   | | popup/      |    | matchmaking/     |     | contest/  dashboard/  |           |
|   +------------+ +-------------+    +------------------+     +-----------------------+           |
+--------------------------------------------------------------------------------------------------+
```

### Storage Schema (`chrome.storage.local`)

```typescript
interface StorageSchema {
  settings: {
    cfHandle: string;
    editorialUnlockMode: "scaled" | "timed" | "manual";
    editorialUnlockMinutes: number;
    hideRating: boolean;
    hideTags: boolean;
    revisitIntervalDays: number[];     // e.g. [3, 7, 14]
    apiPollIntervalSeconds: number;    // default: 30
    contestModeDefaultDuration: number;// default: 120
    cpElo: number;                     // default: 1500
    totalSessions: number;
    eloStreak: number;
    eloStreakLastDate: string | null;  // YYYY-MM-DD
    lastDecayAppliedDate: string | null;
    // Spec 01: Cold-Zone Configuration
    coldBandLowOffset: number;         // default: 100
    coldBandHighOffset: number;        // default: 200
    coldTimeCapMs: number;             // default: 45 * 60000 (2,700,000 ms)
    coldTargetPerWeek: number;         // default: 4
    ratingRefMode: "cf" | "manual";    // default: "cf"
    manualRefRating: number | null;
  };

  sessions: SessionRecord[];           // Completed practice sessions (with Think/Implement/Debug split)
  active_session: SessionRecord | null;// Currently active problem session
  active_contest: ContestRecord | null;// Currently active virtual contest session
  contests: ContestRecord[];           // Completed past virtual contests
  contest_ledger: {                    // Real Codeforces contest ledger (Spec 03)
    [contestId: string]: ContestLedgerRecord;
  };
  ledger_last_sync: number | null;     // Epoch timestamp of last ledger sync
  upsolve_debt: string[];              // Problem IDs needing upsolve (e.g. ["1950A", "1800E"])
  revisit_queue: RevisitItem[];        // Spaced repetition items with numeric dueAt (Spec 04)
  cf_solved_cache: {
    handle: string;
    solvedIds: string[];               // All historical problem IDs solved on CF
    lastFullSyncAt: number;
    lastDeltaSyncAt: number;
  } | null;
  cf_problemset_cache: {
    cachedAt: number;
    problems: CodeforcesProblem[];
  } | null;
  matched_problem_ids: string[];       // Problems already served in matchmaking
  schema_version: number;              // Current version: 2
}
```

---

## 8. Installation & Setup

### Prerequisites
* Google Chrome or any Chromium-based browser (Brave, Edge, Opera, Vivaldi).
* An active [Codeforces](https://codeforces.com) account.

### Step-by-Step Installation

1. **Clone or Download the Repository**:
   ```bash
   git clone https://github.com/DefineAditya/cf-deep-practice.git
   ```
   *(Or download and extract the ZIP file to a permanent folder).*

2. **Open Chrome Extension Management**:
   - Open your browser and navigate to: `chrome://extensions/`
   - Enable **Developer mode** using the toggle in the top-right corner.

3. **Load Unpacked Extension**:
   - Click the **"Load unpacked"** button in the top-left corner.
   - Select the root directory containing `manifest.json`.

4. **Initial Configuration**:
   - Click the **CF Deep Practice** extension icon in your browser toolbar.
   - Click **⚙ Settings** to open the Dashboard Settings modal.
   - Enter your **Codeforces Handle** and click **Save Settings**.
   - Click **"Force Full Solve Sync"** to cache your historical Codeforces solves so the extension never serves problems you have already completed.

5. **Pin Extension**:
   - Pin CF Deep Practice to your toolbar for quick access to matchmaking, active contest timers, and the analytics dashboard.

---

## 9. Project Directory & File Structure

```
cf-deep-practice/
├── manifest.json                  # Manifest V3 extension configuration
├── background/
│   └── service-worker.js          # Background alarms, CF API sync, Elo decay, notifications
├── content/
│   ├── problem-page.js            # In-page DOM injection, HUD timers, phase state machine
│   └── problem-page.css           # Styling for in-page HUD, buttons, and blinded elements
├── contest/
│   ├── contest.html               # Contest runner layout & problem navigation sidebar
│   ├── contest.css                # Teko/JetBrains typography & cyber-dark styling
│   └── contest.js                 # Contest loop, pause/resume, slot replacement, SQI scoring
├── dashboard/
│   ├── dashboard.html             # Full-page analytics, past contests, contest creator
│   ├── dashboard.css              # Dashboard layout, rank card hero, responsive tables
│   ├── dashboard.js               # Analytics charts, data repair, contest generator
│   ├── chart.js                   # Chart.js library bundle
│   └── chartjs-plugin-annotation.js # Annotation plugin for Elo tier boundaries
├── matchmaking/
│   ├── match.html                 # Valorant-style ranked matchmaking lobby
│   ├── match.css                  # Rank card emblem, glow effects, reroll animations
│   └── match.js                   # Match finding logic, weak tag targeting, recency bias
├── popup/
│   ├── popup.html                 # Browser action popup
│   ├── popup.css                  # Popup card styling
│   └── popup.js                   # Active session / contest status monitor
├── icons/                         # 16x16, 48x48, 128x128 extension icons
├── tests/                         # Unit tests for core algorithms & specs
│   ├── test_spec01.js             # Cold-zone metric tests (T1-T14)
│   ├── test_spec02.js             # Timing & phase split tests (T1-T9)
│   ├── test_spec03.js             # Contest ledger tests (T1-T9)
│   └── test_spec04.js             # Spaced revisit badge tests (T1-T11)
└── utils/
    ├── cf-api.js                  # Codeforces REST API client with backoff retry logic
    ├── cold.js                    # Cold-zone metrics, weekly targets, mastery levels
    ├── elo.js                     # CP Elo engine, K-factors, streak multipliers, rank tiers
    ├── ledger.js                  # Contest ledger synchronization & ratio calculations
    ├── revisit.js                 # Spaced repetition, toolbar badge status, cold re-solve
    ├── sqi.js                     # Baseline solve times, SQI formula, letter grading
    ├── storage.js                 # Chrome storage abstraction, atomic updates, migrations
    ├── timer.js                   # High-precision timer formatters & interval runners
    └── timing.js                  # Think / Implement / Debug split algorithm
```

---

## 10. Troubleshooting & Recovery

### Submissions Not Auto-Detecting
* **Check Handle**: Ensure your handle is entered accurately in Settings (case-insensitive).
* **API Queue Delay**: Codeforces API can lag during live rounds. Click the **"Check Submissions"** button on the in-page HUD to trigger an immediate force-poll.
* **API Rate Limits**: The API client automatically backs off with exponential delay if Codeforces returns HTTP 429.

### Accidental Contest or Emergency Cancel
* If Codeforces experiences an outage while you are in a session, click **"⚠ Cancel"** on the problem HUD to delete the active session without penalties.
* If a contest has started with invalid parameters or problem sets, click **"Discard Contest (No Penalty)"** on the contest sidebar or dashboard banner to clear it cleanly.

### State Integrity & Contest Recalculation
* If you ever encounter inconsistencies in past contests or rating calculations, navigate to the **Contests** tab in the Dashboard and click **"Recalculate Contest Scores"**.
* This triggers `repairContestsAndElo()`, which iterates over all historical sessions, recalculates authentic SQI, repairs missing grades, adjusts pause times, and restores your CP Elo.

---

## 11. Limitations & Expectations

* **SQI is Relative**: The Solution Quality Index evaluates performance relative to your own personal median baseline at that rating tier. A high SQI indicates efficient, disciplined execution compared to your typical pace, not necessarily absolute contest dominance.
* **Not a Direct Live Contest Predictor**: While CP Elo and Cold-Zone solve metrics closely track deliberate practice capability and readiness, actual contest performance also depends on contest division dynamics, problem distribution, server queue lag, and live scoreboard strategy.
* **Browser Sandbox & Storage**: All session logs and ledger data are persisted in Chrome extension local storage (`chrome.storage.local`). Regular JSON exports via Dashboard Settings are recommended for backup.

---

## 12. Engineering Improvements & Specifications

For comprehensive technical specifications of recent architectural improvements (including Cold-Zone metrics, automatic debug timing, real contest ledger synchronization, and toolbar revisit badges), see the specifications in [files/IMPROVEMENTS.md](files/IMPROVEMENTS.md).

---

## License

This project is open-source and free to use under the terms of the MIT License.
Codeforces is a registered trademark of Codeforces. This project is an independent community extension and is not officially affiliated with Codeforces.
