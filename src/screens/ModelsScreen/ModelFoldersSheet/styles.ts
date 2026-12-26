import {StyleSheet} from 'react-native';

import {Theme} from '../../../utils/types';

export const createStyles = (theme: Theme) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: 16,
      paddingBottom: 32,
      gap: 12,
    },
    secondary: {
      color: theme.colors.onSurfaceVariant,
    },
    empty: {
      paddingVertical: 8,
    },
    folder: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.outlineVariant,
      borderRadius: 12,
      paddingLeft: 12,
      marginBottom: 8,
    },
    folderHeader: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    folderLabel: {
      flex: 1,
    },
    error: {
      color: theme.colors.error,
      paddingRight: 12,
    },
    radio: {
      paddingHorizontal: 0,
    },
    radioLabel: {
      textAlign: 'left',
    },
  });
