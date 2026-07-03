import { Image, Text, TouchableOpacity, View } from 'react-native';
import React, { useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import type BottomSheet from '@gorhom/bottom-sheet';
import AuthBottomSheet from 'components/bottom-sheets/auth-bottom-sheet';

const Login = () => {
  const authSheetRef = useRef<BottomSheet>(null);

  return (
    <SafeAreaView className="relative flex-1 items-start justify-end gap-3 p-4">
      <Image
        source={require('../assets/overlays/top-overlay.png')}
        className="absolute left-0 top-0 w-screen"
      />
      <Image
        source={require('../assets/overlays/bottom-overlay.png')}
        className="absolute bottom-0 left-0 w-screen"
      />
      <Image
        source={require('../assets/splash.png')}
        className="absolute bottom-0 left-0 -z-10 h-screen w-screen"
      />
      <View>
        <Text className="font-satoshiSemiBold text-4xl capitalize text-white">Your ultimate</Text>
        <Text className="font-satoshiSemiBold text-4xl capitalize text-white">
          Financial partner
        </Text>
      </View>
      <Text className="font-satoshi text-xl text-white">Your complete all-in-one solution.</Text>
      <TouchableOpacity
        className="mx-auto w-full rounded-xl bg-white p-3"
        onPress={() => authSheetRef.current?.expand()}
      >
        <Text className="text-center font-satoshiMedium text-lg text-black">Get Started</Text>
      </TouchableOpacity>
      <AuthBottomSheet sheetRef={authSheetRef} />
    </SafeAreaView>
  );
};

export default Login;
