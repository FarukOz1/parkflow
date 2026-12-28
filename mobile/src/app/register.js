import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import RegisterScreen from '../screens/RegisterScreen';

export default function Register() {
  const { user, signIn } = useAuth();
  if (user) return <Redirect href={user.role === 'operator' ? '/operator' : '/'} />;
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <RegisterScreen
        onRegistered={(token, user) => {
          signIn(token, user);
          router.replace('/');
        }}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/login'))}
      />
    </SafeAreaView>
  );
}
