import 'svs-react-ui/dist/assets/styles/fonts/default.css'

import { useState } from 'react'
import { DefaultThemeProvider, FooterSecondary, HeaderEcom } from 'svs-react-ui'

import styles from './App.module.scss'
import { footerMockData } from './footerMockData'

export const App = () => {
  const [dark, setDark] = useState(false)

  return (
    <DefaultThemeProvider dark={dark}>
      <div id='root'>
        <HeaderEcom needCatalogModal={false} onThemeChange={(value) => setDark(value)} isDarkTheme={dark} />
        <div>
          <div className={styles.placeholder}>
            <h2>Ваш новый проект!</h2>
            <div className={styles.techs}>Vite + React + Typescript</div>
          </div>
        </div>
        <FooterSecondary
          contacts={footerMockData.contacts}
          links={footerMockData.links}
          socialLinks={footerMockData.socialLinks}
          copyrightText={footerMockData.copyrightText}
        />
      </div>
    </DefaultThemeProvider>
  )
}
