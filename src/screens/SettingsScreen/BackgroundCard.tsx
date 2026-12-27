import React, {useCallback, useContext, useEffect, useState} from 'react';
import {AppState, View} from 'react-native';

import {Button, Card, Divider, Text} from 'react-native-paper';

import NativeKeepAlive, {
  type KeepAliveStatus,
} from '../../specs/NativeKeepAlive';
import {
  requestBatteryManually,
  requestNotificationsManually,
} from '../../services/keepAlive/permissions';
import {useTheme} from '../../hooks';
import {L10nContext} from '../../utils';

import {createStyles} from './styles';

export const BackgroundCard: React.FC = () => {
  const theme = useTheme();
  const styles = createStyles(theme);
  const l10n = useContext(L10nContext);
  const strings = l10n.settings.background;
  const [status, setStatus] = useState<KeepAliveStatus>();

  const refresh = useCallback(() => {
    NativeKeepAlive?.getStatus()
      .then(setStatus)
      .catch(error => console.warn('Permission status failed:', error));
  }, []);

  // System dialogs and settings screens both return through 'active'.
  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => subscription.remove();
  }, [refresh]);

  if (!NativeKeepAlive || !status) {
    return null;
  }

  const run = (request: () => Promise<void>) => () => {
    request()
      .then(refresh)
      .catch(error => console.warn('Permission request failed:', error));
  };

  const rows = [
    {
      testID: 'notification-permission',
      label: strings.notificationsLabel,
      granted: status.notificationsEnabled,
      description: status.notificationsEnabled
        ? strings.notificationsOn
        : strings.notificationsOff,
      request: requestNotificationsManually,
    },
    {
      testID: 'battery-exemption',
      label: strings.batteryLabel,
      granted: status.batteryUnrestricted,
      description: status.batteryUnrestricted
        ? strings.batteryOn
        : strings.batteryOff,
      request: requestBatteryManually,
    },
  ];

  return (
    <Card elevation={0} style={styles.card} testID="background-card">
      <Card.Title title={strings.title} />
      <Card.Content>
        <View style={styles.settingItemContainer}>
          <Text variant="labelSmall" style={styles.textDescription}>
            {strings.description}
          </Text>
          {rows.map(row => (
            <React.Fragment key={row.testID}>
              <Divider style={styles.divider} />
              <View style={styles.switchContainer}>
                <View style={styles.textContainer}>
                  <Text variant="titleMedium" style={styles.textLabel}>
                    {row.label}
                  </Text>
                  <Text variant="labelSmall" style={styles.textDescription}>
                    {row.description}
                  </Text>
                </View>
                <Button
                  testID={`${row.testID}-button`}
                  mode="outlined"
                  onPress={run(row.request)}
                  style={styles.menuButton}>
                  {row.granted ? strings.manage : strings.allow}
                </Button>
              </View>
            </React.Fragment>
          ))}
        </View>
      </Card.Content>
    </Card>
  );
};
