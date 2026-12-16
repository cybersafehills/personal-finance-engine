# Builds OneLedgerStoreCheck.xcodeproj: an empty host app + a unit-test bundle that compiles the
# real ../ios/StoreCore.swift and runs it against Apple's StoreKit test session.
# Use run.sh, which also builds, warms the simulator up and runs the tests.
# Needs the xcodeproj gem that CocoaPods installs:
#   GEM_HOME=$(brew --prefix cocoapods)/libexec ruby generate_project.rb
require "xcodeproj"
dir = __dir__
proj = Xcodeproj::Project.new(File.join(dir, "OneLedgerStoreCheck.xcodeproj"))
app = proj.new_target(:application, "Host", :ios, "17.0")
app.build_configurations.each do |c|
  c.build_settings.merge!("PRODUCT_BUNDLE_IDENTIFIER" => "me.oneledger.storekit.host", "GENERATE_INFOPLIST_FILE" => "YES",
    "CODE_SIGNING_ALLOWED" => "NO", "SWIFT_VERSION" => "5.0", "INFOPLIST_KEY_UILaunchScreen_Generation" => "YES")
end
tests = proj.new_target(:unit_test_bundle, "StoreCoreTests", :ios, "17.0")
tests.build_configurations.each do |c|
  c.build_settings.merge!("PRODUCT_BUNDLE_IDENTIFIER" => "me.oneledger.storekit.tests", "GENERATE_INFOPLIST_FILE" => "YES",
    "CODE_SIGNING_ALLOWED" => "NO", "SWIFT_VERSION" => "5.0", "TEST_HOST" => "$(BUILT_PRODUCTS_DIR)/Host.app/Host", "BUNDLE_LOADER" => "$(TEST_HOST)")
end
tests.add_dependency(app)
g = proj.main_group
app.add_file_references([g.new_file("App/HostApp.swift")])
tests.add_file_references([g.new_file("../ios/StoreCore.swift"), g.new_file("Check/StoreCoreTests.swift")])
tests.add_resources([g.new_file("OneLedger.storekit")])
tests.frameworks_build_phase.add_file_reference(proj.frameworks_group.new_file("System/Library/Frameworks/StoreKitTest.framework", :sdk_root))
proj.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.add_test_target(tests)
scheme.save_as(proj.path, "OneLedgerStoreCheck", true)
