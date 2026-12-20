import { expect, test } from 'bun:test'
import { extractReadmeTitle } from '../src/readme.js'

const cases: [string, string, string | null][] = [
  ['ATX Markdown H1', '# Asset Studio', 'Asset Studio'],
  ['Markdown banner image alt', '# ![Design system](https://studio.amansanoj.com/amansanoj/brand?format=banner)', 'Design system'],
  ['Self-referential dynamic README banner alt', '# ![Asset Studio](https://studio.amansanoj.com/amansanoj/asset-studio?format=banner)', 'Asset Studio'],
  ['Mixed acronym casing preserved', '# GitHub API Client', 'GitHub API Client'],
  ['Lowercase i prefix preserved', '# iOS SDK', 'iOS SDK'],
  ['Single word title', '# Pathwise', 'Pathwise'],
  ['HTML h1 text', '<h1>Asset Studio</h1>', 'Asset Studio'],
  ['HTML h1 with img alt', '<h1><img src="banner.png" alt="Design system"></h1>', 'Design system'],
  ['HTML h1 multiline with img', '<h1 align="center">\n  <img src="banner.png" alt="Brand &amp; UI">\n</h1>', 'Brand & UI'],
  ['Setext H1', 'Asset Studio\n============', 'Asset Studio'],
  ['Closing hashes stripped', '# Asset Studio ###', 'Asset Studio'],
  ['Inline formatting stripped', '# **Asset** `Studio`', 'Asset Studio'],
  ['Ignores fenced code block heading', '```sh\n# not a title\n```\n\n# Real Title', 'Real Title'],
  ['Ignores tilde fenced block', '~~~md\n<h1>fake</h1>\n~~~\n\n# Actual Title', 'Actual Title'],
  ['Ignores HTML comment heading', '<!-- # Commented Out -->\n\n# Visible Title', 'Visible Title'],
  ['Ignores multiline HTML comment', '<!--\n<h1>Hidden</h1>\n-->\n# Shown Title', 'Shown Title'],
  ['Ignores YAML frontmatter', '---\ntitle: front\n---\n# Body Title', 'Body Title'],
  ['Ignores H2 when no H1 exists', '## Only Subheading\n\nSome text.', null],
  ['Skips empty image alt and finds next H1', '# ![](banner.png)\n\n# Real Name', 'Real Name'],
  ['No meaningful H1', 'Just a paragraph with no heading.', null],
  ['Empty README', '', null],
]

for (const [label, source, expected] of cases) {
  test(`extractReadmeTitle: ${label}`, () => {
    expect(extractReadmeTitle(source)).toBe(expected)
  })
}
