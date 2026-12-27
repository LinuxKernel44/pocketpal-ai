/**
 * The notification that keeps a loaded model alive in the background, and what
 * ends it: the Unload button, a swipe closing the app, or 30 minutes away.
 */

import {AppState, DeviceEventEmitter} from 'react-native';
import {comparer, reaction} from 'mobx';

import NativeKeepAlive from '../../specs/NativeKeepAlive';
import {modelStore, uiStore} from '../../store';
import {ModelOrigin} from '../../utils/types';

/** The on-device model holding memory, if any. A remote one holds none. */
const loadedModelName = (): string | undefined =>
  modelStore.context && modelStore.activeModel?.origin !== ModelOrigin.REMOTE
    ? modelStore.activeModel?.name
    : undefined;

const sync = () => {
  const name = loadedModelName();
  if (!name) {
    NativeKeepAlive?.stop();
    return;
  }
  const copy = uiStore.l10n.settings.background;
  NativeKeepAlive?.start({
    title: copy.loadedTitle,
    text: name,
    unloadLabel: copy.unloadButton,
    channelName: copy.channelName,
  }).catch(error => console.warn('[keepAlive] start failed:', error));
};

const unload = (release: () => Promise<void>) => () => {
  release().catch(error => console.warn('[keepAlive] unload failed:', error));
};

let started = false;

/**
 * Runs once for the life of the JS context. It is never torn down: the swipe
 * that closes the app unmounts the UI before its event is delivered.
 */
export const initKeepAlive = (): void => {
  if (started || !NativeKeepAlive) {
    return;
  }
  started = true;

  reaction(() => [loadedModelName(), uiStore.language], sync, {
    fireImmediately: true,
    equals: comparer.structural,
  });

  DeviceEventEmitter.addListener(
    'keepAliveUnload',
    unload(() => modelStore.manualReleaseContext()),
  );
  DeviceEventEmitter.addListener(
    'keepAliveTaskRemoved',
    unload(() => modelStore.manualReleaseContext()),
  );
  DeviceEventEmitter.addListener(
    'keepAliveExpired',
    unload(() => modelStore.releaseIdleModel()),
  );
  // Android may have refused to start the service from the background.
  AppState.addEventListener('change', state => {
    if (state === 'active' && loadedModelName()) {
      sync();
    }
  });
};
