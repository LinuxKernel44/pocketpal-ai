/** The two system permissions that let a loaded model stay around. */

import {PermissionsAndroid, Platform} from 'react-native';

import NativeKeepAlive from '../../specs/NativeKeepAlive';
import {uiStore} from '../../store';

/** Android 13 is the first that asks before showing notifications. */
const asksForNotifications = () => Number(Platform.Version) >= 33;

const showNotificationPrompt = () =>
  PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);

/** The one-time requests of the first launch. */
export const requestStartupPermissions = async (): Promise<void> => {
  if (!NativeKeepAlive || uiStore.hasAskedSystemPermissions) {
    return;
  }
  uiStore.markSystemPermissionsAsked();
  try {
    if (asksForNotifications()) {
      await showNotificationPrompt();
    }
    const {batteryUnrestricted} = await NativeKeepAlive.getStatus();
    if (!batteryUnrestricted) {
      await NativeKeepAlive.requestBatteryExemption();
    }
  } catch (error) {
    console.warn('[keepAlive] startup permission request failed:', error);
  }
};

/** The Settings button: prompts while Android still will, else opens settings. */
export const requestNotificationsManually = async (): Promise<void> => {
  if (!NativeKeepAlive) {
    return;
  }
  const {notificationsEnabled} = await NativeKeepAlive.getStatus();
  if (!notificationsEnabled && asksForNotifications()) {
    const result = await showNotificationPrompt();
    // A refusal the user just gave is respected.
    if (result === PermissionsAndroid.RESULTS.DENIED) {
      return;
    }
    if ((await NativeKeepAlive.getStatus()).notificationsEnabled) {
      return;
    }
  }
  await NativeKeepAlive.openNotificationSettings();
};

export const requestBatteryManually = async (): Promise<void> => {
  if (!NativeKeepAlive) {
    return;
  }
  const {batteryUnrestricted} = await NativeKeepAlive.getStatus();
  await (batteryUnrestricted
    ? NativeKeepAlive.openBatterySettings()
    : NativeKeepAlive.requestBatteryExemption());
};
