import * as Location from 'expo-location';

export const NOUAKCHOTT = { lat: 18.0858, lng: -15.9785 };

/** يعيد موقع المستخدم، أو مركز نواكشوط إن رفض الإذن */
export async function getMyLocation() {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { ...NOUAKCHOTT, approximate: true };
    const last = await Location.getLastKnownPositionAsync();
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, approximate: false };
  } catch {
    return { ...NOUAKCHOTT, approximate: true };
  }
}
