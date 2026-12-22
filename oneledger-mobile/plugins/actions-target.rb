# Runs at Podfile evaluation, before CocoaPods inspects the generated project.
require 'xcodeproj'
require 'fileutils'

def ledger_project(root, host_name)
  project = Xcodeproj::Project.open(File.join(root, "#{host_name}.xcodeproj"))
  host = project.targets.find { |t| t.name == host_name && t.product_type == 'com.apple.product-type.application' }
  raise 'OneLedger host missing' unless host
  [project, host]
end

# The extension target and its file group, made once however often this runs.
def ledger_extension(project, root, name)
  dir = File.join(root, name)
  FileUtils.mkdir_p(dir)
  Xcodeproj::Plist.write_to_path({
    'CFBundleDisplayName' => 'OneLedger',
    'CFBundleExecutable' => '$(EXECUTABLE_NAME)',
    'CFBundleIdentifier' => '$(PRODUCT_BUNDLE_IDENTIFIER)',
    'CFBundleName' => '$(PRODUCT_NAME)',
    'CFBundlePackageType' => 'XPC!',
    'CFBundleShortVersionString' => '$(MARKETING_VERSION)',
    'CFBundleVersion' => '$(CURRENT_PROJECT_VERSION)',
    'CFBundleInfoDictionaryVersion' => '6.0',
    'NSExtension' => { 'NSExtensionPointIdentifier' => 'com.apple.widgetkit-extension' }
  }, File.join(dir, 'Info.plist'))
  ext = project.targets.find { |t| t.name == name }
  ext ||= project.new_target(:app_extension, name, :ios, '17.0')
  raise 'Unexpected extension target' unless ext.product_type == 'com.apple.product-type.app-extension'
  group = project.main_group.find_subpath(name, true)
  group.set_source_tree('SOURCE_ROOT')
  group.path = name
  [ext, group]
end

def install_ledger_actions(root, host_name, identifier)
  project, host = ledger_project(root, host_name)
  name = 'OneLedgerActions'
  ext, group = ledger_extension(project, root, name)
  widget = group.files.find { |f| f.path == 'Actions.swift' } || group.new_file('Actions.swift')
  intents = host.source_build_phase.files_references.find { |f| f.path&.end_with?('OneLedgerAppIntents.swift') }
  raise 'Missing shared App Intents' unless intents
  [widget, intents].each { |file| ext.source_build_phase.add_file_reference(file, true) }
  # French for the widget, control and intent text (written by with-native-actions.cjs).
  strings = group.files.find { |f| f.path == 'Localizable.xcstrings' } || group.new_file('Localizable.xcstrings')
  ext.resources_build_phase.add_file_reference(strings, true)
  # The app's own icons as symbols (written by with-native-actions.cjs).
  icons = group.files.find { |f| f.path == 'Assets.xcassets' } || group.new_file('Assets.xcassets')
  ext.resources_build_phase.add_file_reference(icons, true)
  project.root_object.known_regions |= ['fr']
  # French Siri and Shortcuts phrases for the app (fr.lproj/AppShortcuts.strings, written by the plugin).
  host_group = project.main_group.find_subpath(host_name, false)
  raise 'OneLedger host group missing' unless host_group
  phrases = host_group.children.find { |c| c.isa == 'PBXVariantGroup' && c.name == 'AppShortcuts.strings' }
  unless phrases
    phrases = host_group.new_variant_group('AppShortcuts.strings')
    phrases.new_reference(File.join(host_name, 'fr.lproj', 'AppShortcuts.strings')).name = 'fr' # the host group has no path of its own
  end
  host.resources_build_phase.add_file_reference(phrases, true)
  finish_ledger_extension(project, host, ext, root, "#{identifier}.actions", 'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) OL_EXTENSION')
end

# Left to spend (ios-budget-widget.cjs): its own extension, so iOS hides it while the phone is locked.
def install_ledger_budget(root, host_name, identifier)
  project, host = ledger_project(root, host_name)
  name = 'OneLedgerBudget'
  ext, group = ledger_extension(project, root, name)
  add = ->(file) { group.files.find { |f| f.path == file } || group.new_file(file) }
  ext.source_build_phase.add_file_reference(add.call('Budget.swift'), true)
  %w[Localizable.xcstrings Assets.xcassets].each { |file| ext.resources_build_phase.add_file_reference(add.call(file), true) }
  add.call("#{name}.entitlements")
  finish_ledger_extension(project, host, ext, root, "#{identifier}.budget", 'CODE_SIGN_ENTITLEMENTS' => "#{name}/#{name}.entitlements")
end

# Versions and signing that follow the app, then the extension goes inside it.
def finish_ledger_extension(project, host, ext, root, identifier, settings)
  name = ext.name
  host_name = host.name
  host_info = Xcodeproj::Plist.read_from_path(File.join(root, host_name, 'Info.plist'))
  ext.build_configurations.each do |cfg|
    base = host.build_configurations.find { |c| c.name == cfg.name }.build_settings
    version = host_info.fetch('CFBundleShortVersionString')
    build = host_info.fetch('CFBundleVersion')
    version = base.fetch('MARKETING_VERSION') if version == '$(MARKETING_VERSION)'
    build = base.fetch('CURRENT_PROJECT_VERSION') if build == '$(CURRENT_PROJECT_VERSION)'
    cfg.build_settings.merge!({
      'APPLICATION_EXTENSION_API_ONLY' => 'YES',
      'SKIP_INSTALL' => 'YES',
      'PRODUCT_NAME' => '$(TARGET_NAME)',
      'PRODUCT_BUNDLE_IDENTIFIER' => identifier,
      'INFOPLIST_FILE' => "#{name}/Info.plist",
      'SWIFT_VERSION' => '5.0',
      'TARGETED_DEVICE_FAMILY' => '1',
      'LD_RUNPATH_SEARCH_PATHS' => '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks',
      'CURRENT_PROJECT_VERSION' => build,
      'MARKETING_VERSION' => version
    }).merge!(settings)
    cfg.build_settings['DEVELOPMENT_TEAM'] = base['DEVELOPMENT_TEAM'] if base['DEVELOPMENT_TEAM']
  end
  host.add_dependency(ext) unless host.dependencies.any? { |dep| dep.target == ext }
  embed = host.copy_files_build_phases.find { |phase| phase.name == 'Embed OneLedger Actions' }
  embed ||= host.new_copy_files_build_phase('Embed OneLedger Actions')
  embed.dst_subfolder_spec = '13'
  product = embed.files.find { |f| f.file_ref == ext.product_reference }
  product ||= embed.add_file_reference(ext.product_reference)
  product.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
  host.build_phases.delete(embed)
  host.build_phases.insert(host.build_phases.index(host.resources_build_phase) + 1, embed)
  project.save
end
