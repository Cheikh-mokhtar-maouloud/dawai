import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { C } from '../../lib/ui';

const icon = (emoji) => ({ focused }) => <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: C.brand,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerTitleAlign: 'center',
        headerTitleStyle: { fontWeight: '700', color: C.brandDark },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'ابحث عن دواء', tabBarLabel: 'البحث', tabBarIcon: icon('🔍') }} />
      <Tabs.Screen name="pharmacies" options={{ title: 'الصيدليات', tabBarIcon: icon('🏥') }} />
      <Tabs.Screen name="orders" options={{ title: 'حجوزاتي', tabBarIcon: icon('🧾') }} />
      <Tabs.Screen name="doctors" options={{ title: 'الأطباء', tabBarIcon: icon('🩺') }} />
      <Tabs.Screen name="profile" options={{ title: 'حسابي', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}
