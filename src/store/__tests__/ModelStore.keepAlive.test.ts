import {modelStore} from '../ModelStore';
import {modelsList} from '../../../jest/fixtures/models';
import {ModelOrigin} from '../../utils/types';

describe('keeping a model loaded', () => {
  const store = modelStore as any;
  let releaseContext: jest.Mock;

  beforeEach(() => {
    releaseContext = jest.fn().mockResolvedValue(undefined);
    store.releaseContext = releaseContext;
    store.appState = 'background';
    store.wasAutoReleased = false;
    store.lastAutoReleasedModelId = undefined;
  });

  it('moves a saved install to keeping the model loaded, once', () => {
    store.autoReleaseDefaultVersion = 0;
    store.useAutoRelease = true;
    store.adoptKeepLoadedDefault();
    expect(store.useAutoRelease).toBe(false);

    store.updateUseAutoRelease(true);
    store.adoptKeepLoadedDefault();
    expect(store.useAutoRelease).toBe(true);
  });

  it('marks an idle model to be loaded again, then releases it', async () => {
    store.models = [modelsList[0]];
    store.activeModelId = modelsList[0].id;

    await store.releaseIdleModel();

    expect(store.wasAutoReleased).toBe(true);
    expect(store.lastAutoReleasedModelId).toBe(modelsList[0].id);
    expect(releaseContext).toHaveBeenCalledWith();
  });

  it('lets a reply in progress finish first', async () => {
    store.models = [modelsList[0]];
    store.activeModelId = modelsList[0].id;
    const lease = store.generationSlot.tryAcquire(() => ({}));

    const released = store.releaseIdleModel();
    await Promise.resolve();
    expect(releaseContext).not.toHaveBeenCalled();
    expect(lease.signal.aborted).toBe(false);

    lease.end();
    await released;
    expect(releaseContext).toHaveBeenCalled();
  });

  it('keeps the model if the app was reopened meanwhile', async () => {
    store.models = [modelsList[0]];
    store.activeModelId = modelsList[0].id;
    store.appState = 'active';

    await store.releaseIdleModel();

    expect(releaseContext).not.toHaveBeenCalled();
  });

  it('leaves a remote model alone', async () => {
    store.models = [{...modelsList[0], origin: ModelOrigin.REMOTE}];
    store.activeModelId = modelsList[0].id;

    await store.releaseIdleModel();

    expect(releaseContext).not.toHaveBeenCalled();
  });
});
