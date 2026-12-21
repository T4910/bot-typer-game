# words.json

Derived from `google-10000-english-usa-no-swears.txt`
(https://github.com/first20hours/google-10000-english), ordered by frequency,
intersected with the system dictionary (`/usr/share/dict/words`, Webster's 2nd,
public domain) to drop abbreviations and web junk, then filtered through an
extra blocklist (sexual, religious, violent and otherwise sensitive words).

Licence note: the source list permits educational/personal/research use and
recommends against commercial use without an LDC licence. Swap to a
SCOWL-derived list before any commercial release.

# misspelt.json

Every swap of two neighbouring letters after the first, in the 4 and 5 letter
words of `words.json`, in the same order. Swaps that spell a real word are left
out, checked against ENABLE (public domain), the full `google-10000-english`
list with its swear words, `words_alpha.txt` (https://github.com/dwyl/english-words),
and the system's Webster's 2nd and proper names. So are swaps that start like
`pause` or `sticky`, look like a swear word, or read as a name. Rebuild it when `words.json`
changes.
