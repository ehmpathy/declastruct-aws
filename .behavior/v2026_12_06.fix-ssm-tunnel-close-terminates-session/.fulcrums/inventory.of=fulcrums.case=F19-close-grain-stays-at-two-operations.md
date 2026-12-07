# F19 — the close stays at one orchestrator, one failed-open wrapper, and a short classifier ladder

- **fork**: a reviewer asks to split the close into leaf steps, merge the four error predicates into one classifier that returns a closed union, and derive the cache and log paths in one transformer
- **options**
  - (a) split now: leaf steps, one classifier union, one paths transformer
  - (b) keep the grain, which each unit test reaches today
- **taken**: (b). each predicate is a one-condition transformer with its own test, and the ladder in `delSession` reads as five named branches in a fixed order the unit tests pin; the paths derive in two places that differ in intent (the open and the close of one tunnel), so a merge would couple them to save two lines. the wet-over-dry rule fits: two uses sit under the rule of three
- **rework**: clean
- **confidence**: 70%
