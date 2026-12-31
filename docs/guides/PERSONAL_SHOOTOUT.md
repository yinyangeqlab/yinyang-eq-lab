# Personal shootout

[Personal](https://yinyangeq.com/listen?mode=personal) helps one listener find target curves they like. The page plays two curves on the listener's headphones without naming them, and the listener picks A, B or a tie. After some rounds it shows a shortlist. It works without an account and without agreeing to share anything.

The rules below are in [`site/lib/personal-shootout.ts`](../../site/lib/personal-shootout.ts). They are practical ways to spend listening time well, not a statistical test.

## A session

1. Choose the headphones, the pool of targets (2 to 200) and the music: the library, one song, a playlist or a file from the device.
2. Play both sides, then answer A, B, tie or skip. The side each curve plays on is random.
3. Pause at any time. Checkpoints come after 10, 20 or 40 comparisons.
4. Continue with new pairs, or check the finalists on different songs.

The listener can undo the last choice, practice without saving, set a target aside and bring it back. A note suggests a break after 15 minutes on the page.

## How pairs are chosen

- **While some curves are unheard,** a new one meets the strongest curve so far. Every third round compares leading curves with each other instead.
- **Once every curve has been heard,** three rounds of four compare the leader with a strong curve it has met least often. The fourth goes to a curve that has been heard least.
- **Curves that keep losing** appear rarely: at least five rounds, four more losses than wins, losses to three different curves (or every other curve in a smaller pool), and a win rate below 35% counting ties as half wins. Every eighth round can give one of them another chance.
- **Curves that lose nearly always** leave the rotation: at least eight losses in at least 80% of answered rounds, against three different curves or all other curves in a smaller pool. Two curves always stay, and the listener can bring any curve back.

The order comes from a regularized Bradley–Terry model, which takes the strength of the opponents into account. A tie counts as half a win for each side. Skipped rounds count for nothing.

## Finalists and a favorite

Finalist checks open after every curve in rotation has been heard and each leader has at least three rounds against at least two opponents (one in a two-curve pool). A tie for the last finalist spot needs more rounds. Up to three finalists then meet each other on at least two different recordings per pair.

The page names a favorite only if the leader also won more often than it lost in its direct rounds against each other finalist. If the choices go in a circle, there is no clear favorite, and the page says so.

## Loudness and passages

The default, **Loudest**, matches the estimated loudness of A and B for the song and limits their shared level using available headroom. The other choices (−14, −16 or −18 LUFS, or **Off**) keep the earlier 250–2500 Hz reference for comparing the two EQs. Off leaves the recording’s loudness unnormalized. Two sounds can still differ in perceived loudness. Saved runs keep the setting they started with.

A listener can also require the same five seconds on both sides before a choice counts.

## What is saved

- Runs are saved in the browser: up to 500 choices each, with separate runs for different headphones, targets or playback settings. They can be exported as JSON and deleted.
- With [Sync](https://yinyangeq.com/account-sync) on, linked browsers share them.
- Results reach the research database only if the listener switched on sharing for Personal results. They are stored apart from ranked votes and never count as votes.

## Limits

The result describes one person, one pair of headphones and the music that was played. The headphone measurement, the fit on the head, the volume and tiredness can all change it. Trying again on another day is a good check.

## Background

- [ITU-R BS.1284](https://www.itu.int/rec/R-REC-BS.1284) supports comparing the same passage, random order, replays and breaks. Its full test procedure is not used here.
- [ITU-R BS.1116-3](https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1116-3-201502-I!!PDF-E.pdf) describes blind tests for small impairments. Hidden names and practice come from there. Preference is a different question.
- [Jamieson et al., 2015, Sparse Dueling Bandits](https://proceedings.mlr.press/v38/jamieson15.html) shows why it helps to choose pairs by earlier results. This site's rules are not that algorithm and don't share its guarantees.
- [Haddenhorst et al., 2021, Testification of Condorcet Winners](https://proceedings.mlr.press/v161/haddenhorst21a.html) looks at whether one option really beats all others. It is the reason this page can end without a favorite.
