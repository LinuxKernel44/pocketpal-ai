import React, {useContext, useEffect, useState} from 'react';
import {Alert, View} from 'react-native';

import {observer} from 'mobx-react-lite';
import {Button, IconButton, RadioButton, Text} from 'react-native-paper';

import {Sheet} from '../../../components';
import {useTheme} from '../../../hooks';
import {t} from '../../../locales';
import {ModelFolder, modelFolderStore, modelStore} from '../../../store';
import {L10nContext} from '../../../utils';

import {createStyles} from './styles';

interface ModelFoldersSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
}

export const ModelFoldersSheet: React.FC<ModelFoldersSheetProps> = observer(
  ({isVisible, onDismiss}) => {
    const l10n = useContext(L10nContext);
    const theme = useTheme();
    const styles = createStyles(theme);
    const [scanning, setScanning] = useState(false);
    const texts = l10n.models.folders;
    const removed = modelStore.removedFolderModelCount;

    const scan = async (run: () => Promise<void>) => {
      setScanning(true);
      await run();
      setScanning(false);
    };

    useEffect(() => {
      if (isVisible) {
        modelStore.syncModelFolders();
      }
    }, [isVisible]);

    const handleAdd = async () => {
      try {
        if (await modelFolderStore.addFolder()) {
          await scan(modelStore.syncModelFolders);
        }
      } catch (error) {
        Alert.alert(
          texts.addFailed,
          error instanceof Error ? error.message : String(error),
        );
      }
    };

    const handleRemove = (folder: ModelFolder) => {
      Alert.alert(texts.removeFolderTitle, texts.removeFolderMessage, [
        {text: l10n.common.cancel, style: 'cancel'},
        {
          text: texts.remove,
          style: 'destructive',
          onPress: async () => {
            await modelFolderStore.removeFolder(folder.uri);
            await scan(modelStore.syncModelFolders);
          },
        },
      ]);
    };

    return (
      <Sheet
        title={texts.title}
        isVisible={isVisible}
        onClose={onDismiss}
        snapPoints={['70%']}>
        <Sheet.ScrollView contentContainerStyle={styles.content}>
          <Text variant="bodyMedium" style={styles.secondary}>
            {texts.intro}
          </Text>

          {modelFolderStore.folders.length === 0 && (
            <Text variant="bodyMedium" style={styles.empty}>
              {texts.empty}
            </Text>
          )}

          <RadioButton.Group
            value={modelFolderStore.downloadFolderUri ?? ''}
            onValueChange={modelFolderStore.setDownloadFolder}>
            {modelFolderStore.folders.map(folder => {
              const forDownloads =
                modelFolderStore.downloadFolderUri === folder.uri;
              const unreachable = modelFolderStore.unreachable.includes(
                folder.uri,
              );
              return (
                <View
                  key={folder.uri}
                  style={styles.folder}
                  testID={`model-folder-${folder.label}`}>
                  <View style={styles.folderHeader}>
                    <Text variant="titleSmall" style={styles.folderLabel}>
                      {folder.label}
                    </Text>
                    <IconButton
                      icon="close"
                      size={18}
                      accessibilityLabel={`${texts.remove} ${folder.label}`}
                      onPress={() => handleRemove(folder)}
                    />
                  </View>
                  {unreachable && (
                    <Text variant="bodySmall" style={styles.error}>
                      {texts.unreachable}
                    </Text>
                  )}
                  <RadioButton.Item
                    label={
                      forDownloads ? texts.downloadsHere : texts.useForDownloads
                    }
                    value={folder.uri}
                    position="leading"
                    labelVariant="bodyMedium"
                    style={styles.radio}
                    labelStyle={styles.radioLabel}
                  />
                </View>
              );
            })}
          </RadioButton.Group>

          <Button
            mode="contained"
            icon="folder-plus"
            testID="add-model-folder-button"
            onPress={handleAdd}>
            {texts.add}
          </Button>
          {modelFolderStore.folders.length > 0 && (
            <Button
              mode="outlined"
              icon="refresh"
              loading={scanning}
              disabled={scanning}
              onPress={() => scan(modelStore.syncModelFolders)}>
              {texts.rescan}
            </Button>
          )}
          {removed > 0 && (
            <Button
              mode="text"
              icon="restore"
              onPress={() => scan(modelStore.restoreRemovedFolderModels)}>
              {t(texts.restoreRemoved, {count: String(removed)})}
            </Button>
          )}
        </Sheet.ScrollView>
      </Sheet>
    );
  },
);
