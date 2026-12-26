import {isSafePathSegment} from './pathGuard';

/**
 * A file in a folder granted through Android's Storage Access Framework is
 * written `<tree uri>#<relative/path>`. Tree URIs are percent-encoded, so the
 * first `#` always ends the URI. Mirrors SafLocation.parse in Kotlin.
 */
export const isSafPath = (path: string | undefined): path is string =>
  !!path && path.startsWith('content://') && path.includes('#');

export const joinSafPath = (treeUri: string, relativePath: string): string =>
  `${treeUri}#${relativePath}`;

export const splitSafPath = (
  path: string,
): {treeUri: string; relativePath: string} => {
  const cut = path.indexOf('#');
  return {treeUri: path.slice(0, cut), relativePath: path.slice(cut + 1)};
};

export const isSafeRelativePath = (relativePath: string): boolean =>
  relativePath
    .split('/')
    .every(segment => isSafePathSegment(segment, {allowBackslash: true}));

/** "primary:AI/Models" → "AI/Models"; an SD card keeps its volume name. */
export const folderLabel = (documentId: string): string => {
  const cut = documentId.indexOf(':');
  if (cut < 0) {
    return documentId;
  }
  const volume = documentId.slice(0, cut);
  const path = documentId.slice(cut + 1);
  if (volume === 'primary' || volume === 'home') {
    return path || '/';
  }
  return `${volume}/${path}`;
};
