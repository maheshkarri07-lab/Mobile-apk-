# Updating PHARMAMITRA without losing data

1. GitHub repo -> Settings -> Secrets and variables -> Actions -> New repository secret
   Name: ANDROID_KEYSTORE_B64   Value: the full text of mobile/debug.keystore.b64
   (Then you may delete mobile/debug.keystore.b64 from the repo - it is only a fallback.)
2. Every build uses that same key, the same applicationId (com.pharmamitra.app) and a bigger versionCode.
3. ONE-TIME: if the APK now on the phone was signed with a different key, Android refuses the update.
   Storage tab -> Backup JSON now -> uninstall the app -> install the new APK -> Storage -> Restore JSON.
   After that every APK installs over the old one (adb install -r also works).
4. Keep the hidden .github folder when you zip or upload the project.
