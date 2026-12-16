import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import TrackPlayer from 'react-native-track-player';

import App from './App';
import { playbackService } from './src/player/trackService';

// The playback service keeps handling notification / lock-screen controls even
// when the React UI has been killed by the system.
TrackPlayer.registerPlaybackService(() => playbackService);

registerRootComponent(App);
