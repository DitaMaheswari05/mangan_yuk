import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { SettingsModal } from '@/components/ui/SettingsModal';

export default function SettingsScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <SettingsModal
        visible={true}
        onClose={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)/profile');
          }
        }}
      />
    </View>
  );
}
