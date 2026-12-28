import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import LoginScreen from '../screens/LoginScreen';

export default function Login() {
  const { user, signIn } = useAuth();
  if (user) return <Redirect href={user.role === 'operator' ? '/operator' : '/'} />;
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <LoginScreen
        onLogin={(token, user) => {
          signIn(token, user);
          router.replace(user.role === 'operator' ? '/operator' : '/');
        }}
        onRegister={() => router.push('/register')}
      />
    </SafeAreaView>
  );
}
