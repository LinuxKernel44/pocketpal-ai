import {AppState, DeviceEventEmitter, PermissionsAndroid} from 'react-native';
import {runInAction} from 'mobx';

jest.mock('../../../specs/NativeKeepAlive', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    removeListeners: jest.fn(),
    start: jest.fn().mockResolvedValue(true),
    stop: jest.fn(),
    getStatus: jest.fn(),
    requestBatteryExemption: jest.fn().mockResolvedValue(undefined),
    openBatterySettings: jest.fn().mockResolvedValue(undefined),
    openNotificationSettings: jest.fn().mockResolvedValue(undefined),
  },
}));

import NativeKeepAlive from '../../../specs/NativeKeepAlive';
import {modelStore, uiStore} from '../../../store';
import {modelsList} from '../../../../jest/fixtures/models';
import {initKeepAlive} from '..';
import {
  requestBatteryManually,
  requestNotificationsManually,
  requestStartupPermissions,
} from '../permissions';

const native = NativeKeepAlive as jest.Mocked<
  NonNullable<typeof NativeKeepAlive>
>;

const load = () =>
  runInAction(() => {
    modelStore.models = modelsList as any;
    modelStore.activeModelId = modelsList[0].id;
    modelStore.context = {} as any;
  });

const release = () =>
  runInAction(() => {
    modelStore.context = undefined;
  });

describe('keep-alive notification', () => {
  let onAppState: (state: string) => void;

  beforeAll(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _: string,
      listener: (state: string) => void,
    ) => {
      onAppState = listener;
      return {remove: jest.fn()};
    }) as any);
    initKeepAlive();
  });

  beforeEach(() => {
    release();
    jest.clearAllMocks();
  });

  it('shows while a model is loaded and goes when it is released', () => {
    load();
    expect(native.start).toHaveBeenCalledWith({
      title: 'Model loaded',
      text: modelsList[0].name,
      unloadLabel: 'Unload',
      channelName: 'Loaded model',
    });

    release();
    expect(native.stop).toHaveBeenCalled();
  });

  it('is retried on return, but only with a model loaded', () => {
    onAppState('active');
    expect(native.start).not.toHaveBeenCalled();

    load();
    native.start.mockClear();
    onAppState('active');
    expect(native.start).toHaveBeenCalledTimes(1);
  });

  it.each(['keepAliveUnload', 'keepAliveTaskRemoved'])(
    'releases the model for good on %s',
    event => {
      DeviceEventEmitter.emit(event);

      expect(modelStore.manualReleaseContext).toHaveBeenCalled();
      expect(modelStore.releaseIdleModel).not.toHaveBeenCalled();
    },
  );

  it('unloads an idle model so that it comes back', () => {
    DeviceEventEmitter.emit('keepAliveExpired');

    expect(modelStore.releaseIdleModel).toHaveBeenCalled();
    expect(modelStore.manualReleaseContext).not.toHaveBeenCalled();
  });
});

describe('keep-alive permissions', () => {
  const status = (notificationsEnabled: boolean, battery: boolean) => ({
    notificationsEnabled,
    batteryUnrestricted: battery,
  });
  let request: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    const {Platform} = require('react-native');
    Object.defineProperty(Platform, 'Version', {
      configurable: true,
      get: () => 34,
    });
    request = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  });

  it('asks for both once at the first launch', async () => {
    (uiStore as any).hasAskedSystemPermissions = false;
    native.getStatus.mockResolvedValue(status(true, false));

    await requestStartupPermissions();

    expect(uiStore.markSystemPermissionsAsked).toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    expect(native.requestBatteryExemption).toHaveBeenCalled();
  });

  it('asks nothing at later launches', async () => {
    (uiStore as any).hasAskedSystemPermissions = true;

    await requestStartupPermissions();

    expect(request).not.toHaveBeenCalled();
    expect(native.requestBatteryExemption).not.toHaveBeenCalled();
  });

  it('opens settings once Android no longer prompts', async () => {
    native.getStatus.mockResolvedValue(status(false, true));
    request.mockResolvedValue(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);

    await requestNotificationsManually();

    expect(native.openNotificationSettings).toHaveBeenCalled();
  });

  it('respects a refusal just given', async () => {
    native.getStatus.mockResolvedValue(status(false, true));
    request.mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);

    await requestNotificationsManually();

    expect(native.openNotificationSettings).not.toHaveBeenCalled();
  });

  it('requests the battery exemption, then only opens its settings', async () => {
    native.getStatus.mockResolvedValueOnce(status(true, false));
    await requestBatteryManually();
    expect(native.requestBatteryExemption).toHaveBeenCalled();

    native.getStatus.mockResolvedValueOnce(status(true, true));
    await requestBatteryManually();
    expect(native.openBatterySettings).toHaveBeenCalled();
  });
});
