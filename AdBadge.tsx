import { View, Text, StyleSheet } from 'react-native';

export function AdBadge() {
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>إعلان ممول</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: '#FF7A00',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  text: { color: '#000', fontSize: 10, fontWeight: '800' },
});
