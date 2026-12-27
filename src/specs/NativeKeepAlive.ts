import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';

export interface KeepAliveCopy {
  title: string;
  text: string;
  unloadLabel: string;
  channelName: string;
}

export interface KeepAliveStatus {
  notificationsEnabled: boolean;
  batteryUnrestricted: boolean;
}

export interface Spec extends TurboModule {
  addListener(eventName: string): void;
  removeListeners(count: number): void;

  start(copy: KeepAliveCopy): Promise<boolean>;
  stop(): void;

  getStatus(): Promise<KeepAliveStatus>;
  requestBatteryExemption(): Promise<void>;
  openBatterySettings(): Promise<void>;
  openNotificationSettings(): Promise<void>;
}

const NativeKeepAlive: Spec | null =
  Platform.OS === 'android'
    ? TurboModuleRegistry.getEnforcing<Spec>('KeepAliveModule')
    : null;

export default NativeKeepAlive;
