import 'package:flutter_test/flutter_test.dart';
import 'package:gotaungoo_mobile/main.dart';

void main() {
  testWidgets('GoTaungooApp renders cleanly', (WidgetTester tester) async {
    await tester.pumpWidget(const GoTaungooApp());
    expect(find.byType(GoTaungooApp), findsOneWidget);
  });
}
