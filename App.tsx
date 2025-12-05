import React from 'react';
import { ARSceneController } from './components/ARSceneController';

const App: React.FC = () => {
  return (
    <main className="w-screen h-screen flex flex-col">
      <ARSceneController />
    </main>
  );
};

export default App;