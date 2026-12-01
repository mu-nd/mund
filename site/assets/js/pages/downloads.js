// Downloads (downloads/): the files of the version shown, as one tree: a row for each
// folder (a toggle that hides or shows everything under it, its note, the total size
// of its files) and for each file, joined by the lines of the tree.  A folder that
// holds many files starts closed, and a closed folder says how many it holds.

import { h, replace, card, externalLink, pageHeading } from '../core/dom.js';
import { siteUrl } from './site.js';
import { pageUrl } from './route.js';
import { citeSection } from './citebox.js';
import { icon } from './icons.js';
import { CODES, CODE_TITLES } from '../core/vocabulary.js';

/** A folder holding more files than this (directly) starts closed. */
const MANY = 20;

/** What a published file holds (one short note per file; the files under raw/ share the note of their folder). */
function fileNote(path) {
  let m;
  if (path === 'manifest.json') return 'SHA-256 checksums of all files';
  if (path === 'master.json') return 'Facilities, nuclides, Huff factors and constants';
  if ((m = /^([A-Z]+)\.json$/.exec(path))) return `All ${m[1]} data in one file`;
  if ((m = /^csv\/([A-Z]+)\.csv$/.exec(path))) return `All ${m[1]} data`;
  if ((m = /^csv\/[A-Z]+_([A-Z]+)\.csv$/.exec(path))) return `${CODE_TITLES[m[1]] || m[1]} data only`;
  return '';
}

/** What a folder holds (raw/LT/EXP/: its dataset type). */
function folderNote(path) {
  let m;
  if (path === 'csv/') return 'Tables with the converted quantities';
  if (path === 'raw/') return 'The source files as stored';
  if (path === 'raw/master/') return 'One file per table';
  if (/^raw\/[A-Z]+\/$/.test(path)) return 'One file per source';
  if ((m = /^raw\/[A-Z]+\/([A-Z]+)\/$/.exec(path))) return CODE_TITLES[m[1]] || '';
  return '';
}

/**
 * The files in the order of the manifest; the files of one dataset type (csv/LT_EXP.csv, raw/LT/EXP/…)
 * in the order of CODES among those of their sub-library.
 */
function ordered(files) {
  const typed = (f) => /^(csv\/[A-Z]+_|raw\/[A-Z]+\/)([A-Z]+)(?:\.csv$|\/)/.exec(f.path);
  const groups = new Map();
  for (const f of files) {
    const m = typed(f);
    if (m) groups.set(m[1], [...(groups.get(m[1]) || []), f]);
  }
  for (const list of groups.values()) list.sort((a, b) => CODES.indexOf(typed(a)[2]) - CODES.indexOf(typed(b)[2]));
  return files.map((f) => { const m = typed(f); return m ? groups.get(m[1]).shift() : f; });
}

function bytes(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)} MB`;
  if (n >= 1000) return `${Math.round(n / 1000)} kB`;
  return `${n} B`;
}

/** The bytes of some files together. */
const total = (files) => files.reduce((sum, f) => sum + (f.bytes || 0), 0);

/** Split the files beneath a prefix into direct children and folders, in manifest order. */
function byFolder(files, prefix = '') {
  const direct = [], folders = new Map();
  for (const file of files) {
    const name = file.path.slice(prefix.length);
    const slash = name.indexOf('/');
    if (slash < 0) direct.push(file);
    else {
      const folder = name.slice(0, slash + 1);
      if (!folders.has(folder)) folders.set(folder, []);
      folders.get(folder).push(file);
    }
  }
  return { direct, folders };
}

/**
 * The lines of the tree in the first cell of a row at `depth`: a line down each level whose
 * folder has more rows below (`trail`: for each level from 1, whether its folder is the last
 * in the one above), and the branch to the row itself (└ when it is the last of its folder).
 */
function treeLines(depth, trail, last) {
  if (!depth) return null;
  const line = (kind, level) => h('span', { class: `tree-line ${kind}`, 'data-level': level, 'aria-hidden': 'true' });
  return [trail.map((end, level) => (end ? null : line('pipe', level))), line(last ? 'elbow' : 'tee', depth - 1)];
}

export function renderDownloads(root, ctx) {
  const { version, config, versionChoice = null } = ctx;
  const m = version.manifest;
  const url = (path) => siteUrl(`${version.root}${path}`);
  const repo = `https://github.com/${config.repository}`;
  const rows = [];    // every row of the tree with the folder that holds it
  const closed = new Set();    // the folders closed
  const refresh = () => {
    for (const { row, dir } of rows) row.hidden = [...closed].some((folder) => dir.startsWith(folder));
  };
  const add = (row, dir) => { rows.push({ row, dir }); return row; };

  const fileRow = ({ path, bytes: size = null }, prefix, depth, trail, last) => add(h('tr', { class: 'file', 'data-depth': depth },
    h('td', null, treeLines(depth, trail, last), h('span', { class: 'files-icon' }, icon('file')),
      h('a', { href: url(path) }, path.slice(prefix.length))),
    h('td', { class: 'small muted desc' }, fileNote(path)),
    h('td', { class: 'num' }, size === null ? '' : bytes(size))), prefix);

  /** A folder: its row, then the rows of everything under it (hidden while it is closed). */
  function folderRows(prefix, name, files, depth, trail, last) {
    const path = prefix + name;
    const { direct, folders } = byFolder(files, path);
    const mark = h('span', { class: 'files-icon folder' });
    const count = h('span', { class: 'files-count small muted' }, `${files.length} file${files.length === 1 ? '' : 's'}`);
    const toggle = h('button', { type: 'button', class: 'tree-toggle', onclick: () => { setOpen(closed.has(path)); refresh(); } },
      h('span', { class: 'tree-chevron' }, icon('chevron-right')), mark, h('code', null, name));
    function setOpen(open) {
      if (open) closed.delete(path);
      else closed.add(path);
      toggle.setAttribute('aria-expanded', String(open));
      replace(mark, icon(open ? 'folder-open' : 'folder'));
      count.hidden = open;
    }
    setOpen(direct.length <= MANY);
    return [add(h('tr', { class: 'folder', 'data-depth': depth },
      h('th', { scope: depth ? null : 'rowgroup' }, treeLines(depth, trail, last), toggle, count),
      h('td', { class: 'small muted desc' }, folderNote(path)),
      h('td', { class: 'num muted' }, bytes(total(files)))), prefix),
    contents(path, direct, folders, depth + 1, depth ? [...trail, last] : [])];
  }

  /** The rows of a folder's files, then those of its folders. */
  function contents(prefix, direct, folders, depth, trail) {
    const n = direct.length + folders.size;
    return [direct.map((file, i) => fileRow(file, prefix, depth, trail, i === n - 1)),
      [...folders].map(([name, files], i) => folderRows(prefix, name, files, depth, trail, direct.length + i === n - 1))];
  }

  const { direct, folders } = byFolder(ordered(m.files));
  const table = h('table', { class: 'data files' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Name'), h('th', { scope: 'col', class: 'desc' }, 'Description'),
      h('th', { scope: 'col', class: 'num' }, 'Size'))),
    h('tbody', null, [{ path: 'manifest.json' }, ...direct].map((file) => fileRow(file, '', 0, [], false))),
    [...folders].map(([name, files]) => h('tbody', null, folderRows('', name, files, 0, [], false))));
  refresh();

  replace(root,
    pageHeading('Downloads', versionChoice),
    card({
      title: 'Files',
      controls: [
        h('span', { class: 'small muted' }, m.date ? m.date.slice(0, 10) : null,
          m.date && m.commit ? ' · ' : null,
          m.commit ? externalLink(`${repo}/commit/${m.commit}`, h('code', null, m.commit.slice(0, 7))) : null),
        h('span', { class: 'small' }, externalLink(`${repo}/blob/${config.branch}/CHANGELOG.md`, 'Change log')),
        h('a', { class: 'btn primary', href: url(m.archive.path) }, `Download everything (.zip, ${bytes(m.archive.bytes)})`),
      ],
    },
      h('div', { class: 'table-wrap' }, table),
      h('div', { class: 'card-body small muted' }, 'Formats: ',
        h('a', { href: siteUrl('schema/v1/lt.schema.json') }, 'JSON Schema'), ' · ',
        h('a', { href: `${pageUrl('docs/data-format')}#6-published-files` }, 'LT.json'),
        ' · ', h('a', { href: `${pageUrl('docs/data-format')}#csv-columns` }, 'CSV columns'),
        ' · ', h('a', { href: pageUrl('docs/identifiers') }, 'Identifiers'),
        ' · ', h('a', { href: pageUrl('api') }, 'API'))),
    citeSection(config, version));
}
