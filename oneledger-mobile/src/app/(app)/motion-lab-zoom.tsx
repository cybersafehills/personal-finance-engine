import { Redirect, router, Stack } from "expo-router";
import { View } from "react-native";

import { Button, Screen, Text } from "@/components/ds";
import { ZoomTarget } from "@/components/motion/SharedElementZoom";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

export default function MotionLabZoom() {
  const { colors } = useTheme();
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <ZoomTarget>
        <View style={{ height: 320, borderRadius: radii.card, backgroundColor: colors.accentSolid, padding: space[6] }}>
          <Text variant="title" color="onSolid">Zoomed sample</Text>
        </View>
      </ZoomTarget>
      <Button label="Close sample" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
