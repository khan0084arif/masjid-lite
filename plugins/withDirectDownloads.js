const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");

const TEMPLATE_DIR = path.join(__dirname, "native", "android");

function ensurePermission(manifest, permissionName) {
  if (!manifest.manifest["uses-permission"]) {
    manifest.manifest["uses-permission"] = [];
  }
  const permissions = manifest.manifest["uses-permission"];
  const exists = permissions.some(
    (item) => item.$ && item.$["android:name"] === permissionName,
  );
  if (!exists) {
    permissions.push({
      $: { "android:name": permissionName },
    });
  }
}

function ensureFileProvider(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application) return;

  if (!application.provider) {
    application.provider = [];
  }

  const authority = "${applicationId}.directdownload.provider";
  const alreadyExists = application.provider.some(
    (p) => p.$ && p.$["android:authorities"] === authority,
  );

  if (!alreadyExists) {
    application.provider.push({
      $: {
        "android:name": "androidx.core.content.FileProvider",
        "android:authorities": authority,
        "android:exported": "false",
        "android:grantUriPermissions": "true",
      },
      "meta-data": [
        {
          $: {
            "android:name": "android.support.FILE_PROVIDER_PATHS",
            "android:resource": "@xml/direct_download_paths",
          },
        },
      ],
    });
  }
}

function withDirectDownloadFiles(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const androidPackage =
        modConfig.android?.package || "org.masjidmanager.app";
      const pkgPath = androidPackage.replace(/\./g, path.sep);

      const javaTargetDir = path.join(
        projectRoot,
        "android",
        "app",
        "src",
        "main",
        "java",
        pkgPath,
      );
      fs.mkdirSync(javaTargetDir, { recursive: true });

      for (const fileName of [
        "DirectDownloadModule.kt",
        "DirectDownloadPackage.kt",
      ]) {
        const srcPath = path.join(TEMPLATE_DIR, fileName);
        let content = fs.readFileSync(srcPath, "utf8");
        content = content.replace(
          /^package\s+[^\r\n]+/m,
          `package ${androidPackage}`,
        );
        fs.writeFileSync(path.join(javaTargetDir, fileName), content, "utf8");
      }

      const xmlTargetDir = path.join(
        projectRoot,
        "android",
        "app",
        "src",
        "main",
        "res",
        "xml",
      );
      fs.mkdirSync(xmlTargetDir, { recursive: true });
      fs.copyFileSync(
        path.join(TEMPLATE_DIR, "direct_download_paths.xml"),
        path.join(xmlTargetDir, "direct_download_paths.xml"),
      );

      return modConfig;
    },
  ]);
}

function withDirectDownloadMainApplication(config) {
  return withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes("add(DirectDownloadPackage())")) {
      const anchor = "PackageList(this).packages.apply {";
      if (contents.includes(anchor)) {
        contents = contents.replace(
          anchor,
          `${anchor}\n              add(DirectDownloadPackage())`,
        );
      }
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

function withDirectDownloadManifest(config) {
  return withAndroidManifest(config, (modConfig) => {
    ensurePermission(
      modConfig.modResults,
      "android.permission.POST_NOTIFICATIONS",
    );
    ensureFileProvider(modConfig.modResults);
    return modConfig;
  });
}

module.exports = function withDirectDownloads(config) {
  config = withDirectDownloadFiles(config);
  config = withDirectDownloadMainApplication(config);
  config = withDirectDownloadManifest(config);
  return config;
};
