Pod::Spec.new do |s|
  s.name = 'OneLedgerStore'
  s.version = '0.1.0'
  s.summary = 'StoreKit 2 subscriptions'
  s.description = 'Loads products, buys, restores and hands Apple-signed transactions to the app.'
  s.license = { :type => 'MIT' }
  s.author = 'OneLedger'
  s.homepage = 'https://oneledger.me'
  s.platforms = { :ios => '16.0' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'
  s.source_files = '**/*.{h,m,mm,swift}'
end
