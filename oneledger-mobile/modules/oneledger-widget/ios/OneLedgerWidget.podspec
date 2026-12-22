Pod::Spec.new do |s|
  s.name = 'OneLedgerWidget'
  s.version = '0.1.0'
  s.summary = 'Hands the Left to spend widget its figures'
  s.description = 'Writes, reads and clears the one small file the app shares with its budget widget.'
  s.license = { :type => 'MIT' }
  s.author = 'OneLedger'
  s.homepage = 'https://oneledger.me'
  s.platforms = { :ios => '16.0' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WidgetKit'
  s.source_files = '**/*.{h,m,mm,swift}'
end
